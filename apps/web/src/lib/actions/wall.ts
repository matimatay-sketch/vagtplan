"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage } from "./state";

const createSchema = z.object({
  department_id: z.guid(),
  name: z.string().trim().min(1, da.validation.required).max(80),
});

/** A new wall display link; the token is returned once and never stored in clear. */
export async function createWallDisplayAction(input: {
  department_id: string;
  name: string;
}): Promise<{ token: string } | { error: string }> {
  await requireContext(["schedule.manage"]);
  const parsed = createSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? da.common.unknownError };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("create_wall_display", {
    p_department_id: parsed.data.department_id,
    p_name: parsed.data.name,
  });
  if (error || !data) return { error: dbErrorMessage(error) };
  revalidatePath("/vagtplan/skaerme");
  return { token: data };
}

export async function endWallDisplayAction(id: string): Promise<{ error?: string }> {
  await requireContext(["schedule.manage"]);
  if (!z.guid().safeParse(id).success) return { error: da.common.unknownError };
  const supabase = await createClient();
  const { error } = await supabase.rpc("end_wall_display", { p_id: id });
  if (error) return { error: dbErrorMessage(error) };
  revalidatePath("/vagtplan/skaerme");
  return {};
}
