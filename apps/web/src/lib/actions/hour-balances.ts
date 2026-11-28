"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/forms/schemas";
import { hourAccountSchema, hourAdjustmentSchema } from "@/lib/forms/hour-account";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

export async function createHourAccountAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireContext(["settings.manage"]);
  const values = formValues(formData);
  const parsed = hourAccountSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase
    .from("hour_account")
    .insert({ ...parsed.data, organization_id: ctx.organization.id });
  if (error)
    return {
      message: dbErrorMessage(error, { "23505": "Der findes allerede en timekonto med det navn." }),
      values,
    };
  revalidatePath("/indstillinger/opsaetning");
  return { ok: true, message: da.common.saved };
}

export async function archiveHourAccountAction(id: string): Promise<void> {
  await requireContext(["settings.manage"]);
  if (!z.guid().safeParse(id).success) return;
  const supabase = await createClient();
  await supabase
    .from("hour_account")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id);
  revalidatePath("/indstillinger/opsaetning");
}

/** A manual adjustment of an employee's hour balance (absence.manage; insert-only). */
export async function adjustHourBalanceAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireContext(["absence.manage"]);
  const values = formValues(formData);
  const parsed = hourAdjustmentSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase
    .from("hour_posting")
    .insert({ ...parsed.data, organization_id: ctx.organization.id });
  if (error) return { message: dbErrorMessage(error), values };
  revalidatePath(`/medarbejdere/${parsed.data.employee_id}`);
  return { ok: true, message: da.hourBalances.adjusted_ok };
}
