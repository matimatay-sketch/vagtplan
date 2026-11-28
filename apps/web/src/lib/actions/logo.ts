"use server";
import { revalidatePath } from "next/cache";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { da } from "@/lib/i18n/da";
import { dbErrorMessage, type ActionState } from "./state";

const TYPES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"];
const MAX = 1024 * 1024;

/** Uploads the company logo (storage RLS: settings.manage) and points the settings at it. */
export async function saveLogoAction(_prev: ActionState, formData: FormData): Promise<ActionState> {
  const ctx = await requireContext(["settings.manage"]);
  const t = da.logo;
  const supabase = await createClient();
  if (formData.get("remove") === "true") {
    const { error } = await supabase
      .from("organization_settings")
      .update({ logo_path: null })
      .eq("organization_id", ctx.organization.id);
    if (error) return { message: dbErrorMessage(error) };
    revalidatePath("/", "layout");
    return { ok: true, message: t.removed };
  }
  const file = formData.get("logo");
  if (!(file instanceof File) || file.size === 0) return { errors: { logo: t.choose } };
  if (!TYPES.includes(file.type)) return { errors: { logo: t.type } };
  if (file.size > MAX) return { errors: { logo: t.size } };
  const ext = file.type === "image/svg+xml" ? "svg" : file.type.split("/")[1];
  const path = `${ctx.organization.id}/${crypto.randomUUID()}.${ext}`;
  const { error: upload } = await supabase.storage
    .from("logos")
    .upload(path, file, { contentType: file.type });
  if (upload) return { message: t.failed };
  const { error } = await supabase
    .from("organization_settings")
    .update({ logo_path: path })
    .eq("organization_id", ctx.organization.id);
  if (error) return { message: dbErrorMessage(error) };
  revalidatePath("/", "layout");
  return { ok: true, message: t.saved };
}
