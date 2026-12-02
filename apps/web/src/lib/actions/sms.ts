"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/forms/schemas";
import { smsSettingsSchema } from "@/lib/forms/sms";
import { smsLogin, toMsisdn } from "@/lib/domain/sms";
import { sendSms, smsConfigured } from "@/lib/sms/send";
import { ensurePlaceholderLogin } from "@/lib/placeholder-login";
import { env } from "@/lib/env";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

/** Opsætning: SMS on/off, sender and kinds (settings.manage). */
export async function saveSmsSettingsAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireContext(["settings.manage"]);
  const values = formValues(formData);
  const parsed = smsSettingsSchema.safeParse(values);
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

/** Profil: the user's own SMS choices. */
export async function setSmsPreferencesAction(
  schedule: boolean,
  messages: boolean,
): Promise<{ ok: boolean; message: string }> {
  const ctx = await requireContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_sms_preferences", {
    p_org: ctx.organization.id,
    p_schedule: schedule,
    p_messages: messages,
  });
  if (error) return { ok: false, message: dbErrorMessage(error) };
  return { ok: true, message: da.common.saved };
}

/**
 * Sends the employee a one-time login link on SMS (employees.invite). An
 * employee without a login gets a background login first. The link is never
 * stored; the outbox only notes that a login SMS was sent.
 */
export async function sendLoginSmsAction(employeeId: string): Promise<ActionState> {
  const ctx = await requireContext(["employees.invite"]);
  if (!z.guid().safeParse(employeeId).success) return { message: da.common.unknownError };
  const supabase = await createClient();
  // Checks the right and that SMS is on, and notes the SMS (without the link).
  const { data: logId, error: logError } = await supabase.rpc("log_login_sms", {
    p_employee_id: employeeId,
  });
  if (logError || !logId)
    return { message: logError?.hint === "sms_off" ? da.sms.off : dbErrorMessage(logError) };
  if (!smsConfigured()) return { message: da.sms.notConfigured };
  const { data: employee } = await supabase
    .from("employee")
    .select("phone, user_id")
    .eq("id", employeeId)
    .single();
  const to = employee?.phone ? toMsisdn(employee.phone) : null;
  if (!employee || !to) return { message: da.sms.noPhone };

  const service = createServiceClient();
  let email: string | null = null;
  if (employee.user_id) {
    const { data } = await service.auth.admin.getUserById(employee.user_id);
    email = data.user?.email ?? null;
  } else {
    email = await ensurePlaceholderLogin(supabase, service, ctx.organization.id, employeeId);
  }
  if (!email) return { message: da.common.unknownError };
  const { data: link, error: linkError } = await service.auth.admin.generateLink({
    type: "magiclink",
    email,
  });
  if (linkError || !link.properties?.hashed_token) return { message: da.common.unknownError };
  const url = `${env.siteUrl}/auth/callback?token_hash=${link.properties.hashed_token}&type=magiclink`;
  const { data: settings } = await supabase
    .from("organization_settings")
    .select("sms_sender")
    .eq("organization_id", ctx.organization.id)
    .single();
  let ok = false;
  try {
    ok = await sendSms(to, settings?.sms_sender ?? "Turnus", smsLogin(ctx.organization.name, url));
  } catch {
    ok = false;
  }
  await service.rpc("sms_result", {
    p_id: logId,
    p_ok: ok,
    p_error: ok ? "" : "provider refused",
    p_give_up: !ok,
  });
  revalidatePath(`/medarbejdere/${employeeId}`);
  return ok ? { ok: true, message: da.sms.loginSent } : { message: da.sms.failed };
}
