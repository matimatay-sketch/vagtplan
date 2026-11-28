"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/forms/schemas";
import { passwordPolicySchema, passwordSchema } from "@/lib/forms/password";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

/** Starts setting up an authenticator app: a fresh TOTP factor with its QR code. */
export async function startMfaEnrollAction(): Promise<
  { factorId: string; qr: string; secret: string } | { error: string }
> {
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) return { error: da.common.notAllowed };
  // An earlier attempt that was never confirmed would block a new one.
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? [])
    if (f.status === "unverified") await supabase.auth.mfa.unenroll({ factorId: f.id });
  const { data, error } = await supabase.auth.mfa.enroll({
    factorType: "totp",
    friendlyName: `Turnus ${new Date().toISOString().slice(0, 10)}`,
  });
  if (error || !data) return { error: da.common.unknownError };
  return { factorId: data.id, qr: data.totp.qr_code, secret: data.totp.secret };
}

/** Confirms a code from the app: finishes the set-up, or the second step of a login. */
export async function verifyMfaAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const factorId = z.string().min(1).safeParse(formData.get("factor_id"));
  const code = z
    .string()
    .regex(/^\d{6}$/)
    .safeParse(String(formData.get("code") ?? "").replace(/\s/g, ""));
  if (!factorId.success) return { message: da.common.unknownError };
  if (!code.success) return { errors: { code: da.mfa.invalidCode } };
  const supabase = await createClient();
  const { error } = await supabase.auth.mfa.challengeAndVerify({
    factorId: factorId.data,
    code: code.data,
  });
  if (error) return { errors: { code: da.mfa.invalidCode } };
  revalidatePath("/", "layout");
  redirect(String(formData.get("next") ?? "") === "profil" ? "/profil" : "/oversigt");
}

/** Removes the user's authenticator app, unless a profile requires it. */
export async function removeMfaAction(): Promise<ActionState> {
  await requireContext();
  const supabase = await createClient();
  const { data: required } = await supabase.rpc("my_mfa_required");
  if (required) return { message: da.mfa.requiredCannotRemove };
  const { data: factors } = await supabase.auth.mfa.listFactors();
  for (const f of factors?.all ?? []) {
    const { error } = await supabase.auth.mfa.unenroll({ factorId: f.id });
    if (error) return { message: da.common.unknownError };
  }
  revalidatePath("/profil");
  return { ok: true, message: da.mfa.removed };
}

/** Sets the user's own password under the strictest rules of their companies. */
export async function setPasswordAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireContext();
  const supabase = await createClient();
  const { data: policy } = await supabase.rpc("my_password_policy").single();
  const parsed = passwordSchema(policy ?? { min_length: 10, require_mixed: true }).safeParse(
    Object.fromEntries(formData),
  );
  if (!parsed.success) return { errors: fieldErrors(parsed.error) };
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error)
    return {
      message:
        error.code === "same_password"
          ? da.password.same
          : error.code === "weak_password"
            ? da.password.needMixed
            : da.common.unknownError,
    };
  return { ok: true, message: da.password.saved };
}

/** Whether users with a profile must use two-step login (users.manage). */
export async function setProfileMfaAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireContext(["users.manage"]);
  const id = z.guid().safeParse(formData.get("profile_id"));
  if (!id.success) return { message: da.common.unknownError };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("permission_profile")
    .update({ requires_mfa: formData.get("requires_mfa") === "on" })
    .eq("id", id.data)
    .eq("organization_id", ctx.organization.id)
    .select("id");
  if (error) return { message: dbErrorMessage(error) };
  if (!data?.length) return { message: da.common.notAllowed };
  revalidatePath("/indstillinger/rettigheder");
  return { ok: true, message: da.common.saved };
}

/** The company's password rules (settings.manage). */
export async function savePasswordPolicyAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireContext(["settings.manage"]);
  const values = formValues(formData);
  const parsed = passwordPolicySchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update(parsed.data)
    .eq("organization_id", ctx.organization.id);
  if (error) return { message: dbErrorMessage(error), values };
  revalidatePath("/indstillinger/opsaetning");
  return { ok: true, message: da.common.saved };
}
