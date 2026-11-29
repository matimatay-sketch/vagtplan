"use server";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { departmentSchema, fieldErrors } from "@/lib/forms/schemas";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, formValues, type ActionState } from "./state";

const nameTaken = { "23505": da.departments.nameTaken };

export async function createDepartmentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const ctx = await requireContext(["departments.manage"]);
  const values = formValues(formData);
  const parsed = departmentSchema.safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase
    .from("department")
    .insert({ organization_id: ctx.organization.id, name: parsed.data.name });
  if (error) return { message: dbErrorMessage(error, nameTaken), values };
  revalidatePath("/afdelinger");
  revalidatePath("/min-vagtplan");
  revalidatePath("/vagtplan", "layout");
  return { ok: true, message: da.common.saved };
}

export async function renameDepartmentAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireContext(["departments.manage"]);
  const values = formValues(formData);
  const parsed = departmentSchema.extend({ id: z.guid() }).safeParse(values);
  if (!parsed.success) return { errors: fieldErrors(parsed.error), values };
  const supabase = await createClient();
  const { error } = await supabase
    .from("department")
    .update({ name: parsed.data.name })
    .eq("id", parsed.data.id);
  if (error) return { message: dbErrorMessage(error, nameTaken), values };
  revalidatePath("/afdelinger");
  revalidatePath("/min-vagtplan");
  revalidatePath("/vagtplan", "layout");
  return { ok: true, message: da.common.saved };
}

export async function archiveDepartmentAction(formData: FormData) {
  await requireContext(["departments.manage"]);
  const id = z.guid().parse(formData.get("id"));
  const supabase = await createClient();
  const { error } = await supabase
    .from("department")
    .update({ archived_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidatePath("/afdelinger");
  revalidatePath("/medarbejdere", "layout");
}

export async function addManagerAction(formData: FormData) {
  const ctx = await requireContext(["users.manage"]);
  const input = z
    .object({ department_id: z.guid(), user_id: z.guid() })
    .parse(Object.fromEntries(formData));
  const supabase = await createClient();
  const { error } = await supabase
    .from("department_manager")
    .insert({ ...input, organization_id: ctx.organization.id });
  if (error && error.code !== "23505") throw new Error(dbErrorMessage(error));
  revalidatePath("/afdelinger");
  revalidatePath("/medarbejdere", "layout");
}

/** Makes a user responsible for the departments their own employee record is in. */
export async function addManagerForOwnDepartmentsAction(formData: FormData) {
  const ctx = await requireContext(["users.manage"]);
  const input = z
    .object({ employee_id: z.guid(), user_id: z.guid() })
    .parse(Object.fromEntries(formData));
  const supabase = await createClient();
  const { data: links } = await supabase
    .from("employee_department")
    .select("department_id")
    .eq("employee_id", input.employee_id);
  for (const l of links ?? []) {
    const { error } = await supabase.from("department_manager").insert({
      organization_id: ctx.organization.id,
      department_id: l.department_id,
      user_id: input.user_id,
    });
    if (error && error.code !== "23505") throw new Error(dbErrorMessage(error));
  }
  revalidatePath("/afdelinger");
  revalidatePath("/medarbejdere", "layout");
}

export async function removeManagerAction(formData: FormData) {
  await requireContext(["users.manage"]);
  const input = z
    .object({ department_id: z.guid(), user_id: z.guid() })
    .parse(Object.fromEntries(formData));
  const supabase = await createClient();
  const { error } = await supabase
    .from("department_manager")
    .delete()
    .eq("department_id", input.department_id)
    .eq("user_id", input.user_id);
  if (error) throw new Error(dbErrorMessage(error));
  revalidatePath("/afdelinger");
  revalidatePath("/medarbejdere", "layout");
}

/** Per department: swap approval and e-mail notifications for messages. */
export async function updateDepartmentMessagingAction(
  _prev: ActionState,
  formData: FormData,
): Promise<ActionState> {
  await requireContext(["departments.manage"]);
  const input = z
    .object({
      id: z.guid(),
      swap_requires_approval: z.string().nullish(),
      message_email: z.string().nullish(),
      availability_enabled: z.enum(["inherit", "on", "off"]).default("inherit"),
      open_shift_requires_approval: z.string().nullish(),
      release_requires_approval: z.string().nullish(),
    })
    .safeParse(Object.fromEntries(formData));
  if (!input.success) return { message: da.common.unknownError };
  const supabase = await createClient();
  const { data, error } = await supabase
    .from("department")
    .update({
      swap_requires_approval: !!input.data.swap_requires_approval,
      message_email: !!input.data.message_email,
      availability_enabled:
        input.data.availability_enabled === "inherit"
          ? null
          : input.data.availability_enabled === "on",
    })
    .eq("id", input.data.id)
    .select("id");
  if (error) return { message: dbErrorMessage(error) };
  if (!data?.length) return { message: da.common.notAllowed };
  revalidatePath("/afdelinger");
  revalidatePath("/min-vagtplan");
  revalidatePath("/vagtplan", "layout");
  return { ok: true, message: da.common.saved };
}
