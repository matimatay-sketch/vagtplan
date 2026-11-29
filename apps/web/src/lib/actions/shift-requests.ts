"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { isValidIsoDate } from "@/lib/domain/civil-date";
import { localInstants } from "@/lib/schedule/breaks";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

const t = da.shiftRequests;
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, da.schedule.invalidTime);

const hintText = (error: { code?: string; hint?: string } | null) =>
  (error?.hint && t.errors[error.hint]) || dbErrorMessage(error);

function refresh() {
  revalidatePath("/min-vagtplan");
  revalidatePath("/oversigt");
  revalidatePath("/aktiviteter", "layout");
  revalidatePath("/vagtplan", "layout");
}

/** The employee releases their shift or asks for other times (with a reason). */
export async function requestShiftChangeAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireContext();
  const values = formValues(formData);
  const p = z
    .object({
      shift_id: z.guid(),
      kind: z.enum(["release", "change"]),
      date: z.string().refine(isValidIsoDate).optional(),
      start_time: hhmm.optional(),
      end_time: hhmm.optional(),
      note: z.string().trim().max(500, da.validation.tooLong).optional(),
    })
    .safeParse(values);
  if (!p.success)
    return {
      errors: Object.fromEntries(p.error.issues.map((i) => [String(i.path[0]), i.message])),
      values,
    };
  const f = p.data;
  let times: { start_at: string; end_at: string } | null = null;
  if (f.kind === "change") {
    if (!f.date || !f.start_time || !f.end_time)
      return { errors: { end_time: t.timesNeeded }, values };
    if (!f.note) return { errors: { note: t.reasonNeeded }, values };
    times = localInstants(f.date, f.start_time, f.end_time, f.end_time <= f.start_time);
  }
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("request_shift_change", {
    p_shift_id: f.shift_id,
    p_kind: f.kind,
    ...(times ? { p_new_start_at: times.start_at, p_new_end_at: times.end_at } : {}),
    ...(f.note ? { p_note: f.note } : {}),
  });
  if (error) return { message: hintText(error), values };
  refresh();
  return {
    ok: true,
    message:
      data === "approved" ? t.released : f.kind === "release" ? t.releaseAsked : t.changeAsked,
  };
}

export async function withdrawShiftRequestAction(id: string): Promise<ActionState> {
  await requireContext();
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_shift_request", { p_id: z.guid().parse(id) });
  if (error) return { message: dbErrorMessage(error) };
  refresh();
  return { ok: true, message: t.withdrawn };
}

/** The leader decides. RLS shows the request only to the department's planners. */
export async function decideShiftRequestAction(id: string, approve: boolean): Promise<ActionState> {
  const ctx = await requireContext(["schedule.manage"]);
  const supabase = await createClient();
  const { data: r } = await supabase
    .from("shift_request")
    .select("id, status")
    .eq("id", z.guid().parse(id))
    .maybeSingle();
  if (!r) return { message: da.common.notAllowed };
  const { error } = await createServiceClient().rpc("decide_shift_request", {
    p_actor: ctx.userId,
    p_id: r.id,
    p_approve: approve,
  });
  if (error) return { message: hintText(error) };
  refresh();
  return { ok: true, message: approve ? t.approved : t.rejected };
}
