import { z } from "zod";
import { da } from "@/lib/i18n/da";

const time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, da.validation.required);

/** A staffing need: weekday 1–7, a window (past midnight when the end is earlier), and a number. */
export const staffingNeedSchema = z
  .object({
    department_id: z.guid(),
    weekday: z.coerce.number().int().min(1).max(7),
    start_time: time,
    end_time: time,
    required: z.coerce.number().int().min(1, da.validation.required).max(200),
  })
  .refine((v) => v.start_time !== v.end_time, {
    message: da.staffing.invalid,
    path: ["end_time"],
  });
