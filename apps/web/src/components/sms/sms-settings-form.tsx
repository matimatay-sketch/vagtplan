"use client";
import { useActionState } from "react";
import { Input } from "@/components/ui/input";
import { Field, FormMessage, SubmitButton, fieldProps } from "@/components/form";
import { saveSmsSettingsAction } from "@/lib/actions/sms";
import { initialActionState } from "@/lib/actions/state";
import { da } from "@/lib/i18n/da";

export function SmsSettingsForm({
  enabled,
  sender,
  kinds,
  configured,
}: {
  enabled: boolean;
  sender: string;
  kinds: string[];
  configured: boolean;
}) {
  const [state, action] = useActionState(saveSmsSettingsAction, initialActionState);
  const t = da.sms;
  const v = state.values;
  const checked = (name: string, initial: boolean) => (v ? v[name] === "on" : initial);
  return (
    <form action={action} className="grid gap-3" noValidate>
      <FormMessage state={state} />
      {!configured ? <p className="text-sm text-warning-foreground">{t.notConfigured}</p> : null}
      <label className="flex items-center gap-2 text-sm font-medium">
        <input
          key={`e-${!!v}`}
          type="checkbox"
          name="sms_enabled"
          defaultChecked={checked("sms_enabled", enabled)}
          className="size-4 accent-primary"
        />
        {t.enabled}
      </label>
      <Field
        label={t.sender}
        htmlFor="sms_sender"
        error={state.errors?.sms_sender}
        className="max-w-56"
      >
        <Input maxLength={11} {...fieldProps("sms_sender", state, sender)} />
      </Field>
      <fieldset className="grid gap-1.5 text-sm">
        <legend className="mb-1 font-medium">{t.kinds}</legend>
        <label className="flex items-center gap-2">
          <input
            key={`s-${!!v}`}
            type="checkbox"
            name="kind_schedule"
            defaultChecked={checked("kind_schedule", kinds.includes("schedule"))}
            className="size-4 accent-primary"
          />
          {t.kindSchedule}
        </label>
        <label className="flex items-center gap-2">
          <input
            key={`m-${!!v}`}
            type="checkbox"
            name="kind_message"
            defaultChecked={checked("kind_message", kinds.includes("message"))}
            className="size-4 accent-primary"
          />
          {t.kindMessage}
        </label>
      </fieldset>
      <SubmitButton variant="outline" className="justify-self-start">
        {t.save}
      </SubmitButton>
    </form>
  );
}
