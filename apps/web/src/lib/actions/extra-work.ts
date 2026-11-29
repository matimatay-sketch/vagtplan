"use server";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { hoursToMinutes, parseDanishDecimal } from "@/lib/domain/numbers";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

/** The employee's own wish for more shifts (Profil). */
export async function setExtraWorkAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireContext();
  const values = formValues(formData);
  const wants = formData.get("wants_extra_work") === "on";
  const raw = String(formData.get("max_hours") ?? "").trim();
  let maxMinutes: number | null = null;
  if (wants && raw) {
    const h = parseDanishDecimal(raw);
    maxMinutes = h === null ? null : hoursToMinutes(h);
    if (maxMinutes === null || maxMinutes < 30 || maxMinutes > 3000)
      return { errors: { max_hours: da.extraWork.invalidHours }, values };
  }
  const supabase = await createClient();
  const { error } = await supabase.rpc("set_extra_work", {
    p_wants: wants,
    p_max_minutes: maxMinutes ?? undefined,
  });
  if (error) return { message: dbErrorMessage(error), values };
  revalidatePath("/profil");
  revalidatePath("/vagtplan");
  return { ok: true, message: da.extraWork.saved };
}
