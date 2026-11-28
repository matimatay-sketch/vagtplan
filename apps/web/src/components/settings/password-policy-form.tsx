"use client";
import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { Field, FormMessage, SubmitButton, fieldProps } from "@/components/form";
import { savePasswordPolicyAction } from "@/lib/actions/security";
import { initialActionState } from "@/lib/actions/state";
import { da } from "@/lib/i18n/da";

/** Opsætning: how long a password must be, and whether it needs letters and digits. */
export function PasswordPolicyForm({
  minLength,
  requireMixed,
}: {
  minLength: number;
  requireMixed: boolean;
}) {
  const [state, action] = useActionState(savePasswordPolicyAction, initialActionState);
  const t = da.password;
  return (
    <form action={action} className="grid gap-3" noValidate>
      <FormMessage state={state} />
      <Field
        label={t.minLength}
        htmlFor="password_min_length"
        error={state.errors?.password_min_length}
        className="max-w-40"
      >
        <Input
          type="number"
          min={8}
          max={64}
          {...fieldProps("password_min_length", state, String(minLength))}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          name="password_require_mixed"
          defaultChecked={requireMixed}
          className="size-4 accent-primary"
        />
        {t.requireMixed}
      </label>
      <SubmitButton variant="outline" className="justify-self-start">
        {t.savePolicy}
      </SubmitButton>
    </form>
  );
}
