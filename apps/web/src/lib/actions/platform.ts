"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requirePlatformAdmin } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { env } from "@/lib/env";
import { fieldErrors } from "@/lib/forms/schemas";
import { customerFormSchema, inviteAdminSchema, platformAdminSchema } from "@/lib/forms/platform";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

/**
 * Makes `email` administrator of `organizationId`. An unknown address gets an
 * invitation through the service client – only after the database has
 * confirmed (via the caller's own session) that the caller is a platform
 * administrator.
 */
async function addAdministrator(organizationId: string, email: string): Promise<string | null> {
  const supabase = await createClient();
  const { data: existing, error: lookupError } = await supabase.rpc("platform_user_id", {
    p_email: email,
  });
  if (lookupError) return dbErrorMessage(lookupError);

  let userId = existing;
  if (!userId) {
    const service = createServiceClient();
    const { data, error } = await service.auth.admin.inviteUserByEmail(email, {
      redirectTo: `${env.siteUrl}/auth/callback`,
    });
    if (error || !data.user) return da.platform.inviteFailed;
    userId = data.user.id;
  }
  const { error } = await supabase.rpc("platform_add_owner", {
    p_org: organizationId,
    p_user: userId,
  });
  return error ? dbErrorMessage(error) : null;
}

export async function createCustomerAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requirePlatformAdmin();
  const values = formValues(formData);
  const parsed = customerFormSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };

  const supabase = await createClient();
  const { data: orgId, error } = await supabase.rpc("platform_create_organization", {
    p_name: parsed.data.name,
    ...(parsed.data.starter_kit ? { p_starter_kit: parsed.data.starter_kit } : {}),
  });
  if (error || !orgId) return { message: dbErrorMessage(error), values };
  revalidatePath("/platform");
  // The customer exists even if the invitation fails; it can be resent from the list.
  const problem = await addAdministrator(orgId, parsed.data.admin_email);
  if (problem) return { message: problem, values };
  return { ok: true, message: da.platform.created };
}

export async function inviteCustomerAdminAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requirePlatformAdmin();
  const values = formValues(formData);
  const parsed = inviteAdminSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const problem = await addAdministrator(parsed.data.organization_id, parsed.data.admin_email);
  if (problem) return { message: problem, values };
  revalidatePath("/platform");
  return { ok: true, message: da.platform.invited };
}

export async function applyStarterKitAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requirePlatformAdmin();
  const p = z
    .object({ organization_id: z.guid(), starter_kit: z.string().trim().min(1) })
    .safeParse(Object.fromEntries(formData));
  if (!p.success) return { message: da.common.unknownError };
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_apply_starter_kit", {
    p_org: p.data.organization_id,
    p_starter_kit: p.data.starter_kit,
  });
  if (error)
    return {
      message: error.hint === "kit_applied" ? da.platform.starterKitApplied : dbErrorMessage(error),
    };
  revalidatePath("/platform");
  return { ok: true, message: da.platform.starterKitAdded };
}

export async function setCustomerArchivedAction(formData: FormData) {
  await requirePlatformAdmin();
  const p = z
    .object({ organization_id: z.guid(), archived: z.enum(["true", "false"]) })
    .parse(Object.fromEntries(formData));
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_set_archived", {
    p_org: p.organization_id,
    p_archived: p.archived === "true",
  });
  if (error) throw new Error(dbErrorMessage(error));
  revalidatePath("/platform");
}

/**
 * Makes `email` platform administrator. An unknown address gets an invitation
 * through the service client, only after the database has confirmed (via the
 * caller's own session) that the caller is a platform administrator.
 */
export async function addPlatformAdminAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requirePlatformAdmin();
  const values = formValues(formData);
  const parsed = platformAdminSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { data: existing, error: lookupError } = await supabase.rpc("platform_user_id", {
    p_email: parsed.data.email,
  });
  if (lookupError) return { message: dbErrorMessage(lookupError), values };
  let userId = existing;
  if (!userId) {
    const service = createServiceClient();
    const { data, error } = await service.auth.admin.inviteUserByEmail(parsed.data.email, {
      redirectTo: `${env.siteUrl}/auth/callback`,
    });
    if (error || !data.user) return { message: da.platform.inviteFailed, values };
    userId = data.user.id;
  }
  const { error } = await supabase.rpc("platform_add_admin", { p_user: userId });
  if (error) return { message: dbErrorMessage(error), values };
  revalidatePath("/platform/administratorer");
  return { ok: true, message: existing ? da.platformAdmins.added : da.platformAdmins.invited };
}

export async function removePlatformAdminAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requirePlatformAdmin();
  const p = z.object({ user_id: z.guid() }).safeParse(Object.fromEntries(formData));
  if (!p.success) return { message: da.common.unknownError };
  const supabase = await createClient();
  const { error } = await supabase.rpc("platform_remove_admin", { p_user: p.data.user_id });
  if (error)
    return {
      message:
        error.hint === "platform_self" ? da.platformAdmins.cannotRemoveSelf : dbErrorMessage(error),
    };
  revalidatePath("/platform/administratorer");
  return { ok: true, message: da.platformAdmins.removed };
}
