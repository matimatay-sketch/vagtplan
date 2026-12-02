import { z } from "zod";
import { da } from "@/lib/i18n/da";

const box = z
  .string()
  .nullish()
  .transform((v) => v === "on");

/** Opsætning → SMS. The sender is what phones show (11 plain characters at most). */
export const smsSettingsSchema = z
  .object({
    sms_enabled: box,
    sms_sender: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9 ]{1,11}$/, da.sms.senderInvalid),
    kind_schedule: box,
    kind_message: box,
  })
  .transform((v) => ({
    sms_enabled: v.sms_enabled,
    sms_sender: v.sms_sender,
    sms_kinds: [v.kind_schedule && "schedule", v.kind_message && "message"].filter(
      (k): k is string => !!k,
    ),
  }));
