import { z } from "zod";
import { da } from "@/lib/i18n/da";

export type PasswordPolicy = { min_length: number; require_mixed: boolean };

/** A new password under the company's rules (my_password_policy). */
export const passwordSchema = (policy: PasswordPolicy) =>
  z
    .object({
      password: z
        .string()
        .min(policy.min_length, da.password.tooShort(policy.min_length))
        .max(72, da.password.tooLong)
        .refine((v) => !policy.require_mixed || (/\p{L}/u.test(v) && /\p{N}/u.test(v)), {
          message: da.password.needMixed,
        }),
      repeat: z.string(),
    })
    .refine((v) => v.password === v.repeat, { message: da.password.mismatch, path: ["repeat"] });

/** The company's rules as set on Opsætning. */
export const passwordPolicySchema = z.object({
  password_min_length: z.coerce.number().int().min(8).max(64),
  password_require_mixed: z
    .string()
    .nullish()
    .transform((v) => v === "on"),
});
