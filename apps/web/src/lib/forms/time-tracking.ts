import { z } from "zod";

const box = z
  .string()
  .nullish()
  .transform((v) => v === "on");

export const DESCRIPTION_MODES = ["off", "optional", "required"] as const;
export type DescriptionMode = (typeof DESCRIPTION_MODES)[number];

/** Opsætning → Tidsregistrering: what employees can do when they register time. */
export const timeTrackingSchema = z.object({
  time_switch_enabled: box,
  time_calendar_enabled: box,
  time_reason_required: box,
  time_description: z
    .enum(DESCRIPTION_MODES)
    .nullish()
    .transform((v) => v ?? "off"),
});

/** Whether a description is missing or too long under the organization's setting. */
export function descriptionProblem(
  mode: DescriptionMode,
  description: string | null | undefined,
): "required" | "too_long" | null {
  const text = (description ?? "").trim();
  if (text.length > 500) return "too_long";
  if (mode === "required" && text.length === 0) return "required";
  return null;
}
