"use server";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { fieldErrors } from "@/lib/forms/schemas";
import { timeTrackingSchema } from "@/lib/forms/time-tracking";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

/** Opsætning → Tidsregistrering: switching project, descriptions and the calendar. */
export async function saveTimeTrackingAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireContext(["settings.manage"]);
  const values = formValues(formData);
  const parsed = timeTrackingSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase
    .from("organization_settings")
    .update(parsed.data)
    .eq("organization_id", ctx.organization.id);
  if (error) return { message: dbErrorMessage(error), values };
  revalidatePath("/indstillinger/opsaetning");
  revalidatePath("/tid", "layout");
  return { ok: true, message: da.common.saved };
}
