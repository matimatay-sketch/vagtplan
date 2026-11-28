"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/forms/schemas";
import { staffingNeedSchema } from "@/lib/forms/staffing";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

function revalidateStaffing() {
  revalidatePath("/vagtplan/bemanding");
  revalidatePath("/vagtplan");
}

export async function addStaffingNeedAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireContext(["schedule.manage"]);
  const values = formValues(formData);
  const parsed = staffingNeedSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase
    .from("staffing_need")
    .insert({ ...parsed.data, organization_id: ctx.organization.id });
  if (error) return { message: dbErrorMessage(error), values };
  revalidateStaffing();
  return { ok: true, message: da.common.saved };
}

/** Removes a need (kept with archived_at, like everything else). */
export async function removeStaffingNeedAction(id: string): Promise<void> {
  await requireContext(["schedule.manage"]);
  if (!z.guid().safeParse(id).success) return;
  const supabase = await createClient();
  await supabase
    .from("staffing_need")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id);
  revalidateStaffing();
}
