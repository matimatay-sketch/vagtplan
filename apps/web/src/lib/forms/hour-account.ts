import { z } from "zod";
import { da } from "@/lib/i18n/da";
import { hoursToMinutes, parseDanishDecimal } from "@/lib/domain/numbers";

/** A code for the account from its name: lowercase ASCII and underscores. */
function codeFrom(name: string): string {
  return name
    .toLowerCase()
    .replace(/æ/g, "ae")
    .replace(/ø/g, "oe")
    .replace(/å/g, "aa")
    .normalize("NFD")
    .replace(/[^a-z]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

export const hourAccountSchema = z
  .object({
    name: z.string().trim().min(1, da.validation.required).max(80),
    pay_codes: z
      .string()
      .nullish()
      .transform((v) =>
        (v ?? "")
          .split(",")
          .map((c) => c.trim())
          .filter(Boolean),
      ),
    absence_type: z
      .string()
      .nullish()
      .transform((v) => (v?.trim() ? v.trim() : null)),
  })
  .transform((v) => ({
    name: v.name,
    code: codeFrom(v.name) || "konto",
    pay_codes: v.pay_codes,
    absence_type: v.absence_type,
  }));

export const hourAdjustmentSchema = z
  .object({
    employee_id: z.guid(),
    account_id: z.guid(),
    hours: z.string(),
    note: z.string().trim().min(1, da.validation.required).max(500),
  })
  .transform((v, ctx) => {
    const negative = v.hours.trim().startsWith("-");
    const h = parseDanishDecimal(v.hours.trim().replace(/^[-+]/, ""));
    const minutes = h === null ? 0 : hoursToMinutes(h) * (negative ? -1 : 1);
    if (!minutes) {
      ctx.addIssue({ code: "custom", message: da.hourBalances.invalidHours, path: ["hours"] });
      return z.NEVER;
    }
    return { employee_id: v.employee_id, account_id: v.account_id, minutes, note: v.note };
  });
