"use client";
import { useActionState } from "react";
import { NativeSelect } from "@/components/ui/native-select";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { saveTimeTrackingAction } from "@/lib/actions/time-tracking";
import { initialActionState } from "@/lib/actions/state";
import { DESCRIPTION_MODES, type DescriptionMode } from "@/lib/forms/time-tracking";
import { da } from "@/lib/i18n/da";

export function TimeTrackingForm({
  switchEnabled,
  calendarEnabled,
  reasonRequired,
  description,
}: {
  switchEnabled: boolean;
  calendarEnabled: boolean;
  reasonRequired: boolean;
  description: DescriptionMode;
}) {
  const [state, action] = useActionState(saveTimeTrackingAction, initialActionState);
  const t = da.timeTracking;
  const v = state.values;
  const checked = (name: string, initial: boolean) => (v ? v[name] === "on" : initial);
  return (
    <form action={action} className="grid gap-3" noValidate data-testid="time-tracking-settings">
      <FormMessage state={state} />
      <label className="flex items-start gap-2 text-sm">
        <input
          key={`s-${!!v}`}
          type="checkbox"
          name="time_switch_enabled"
          defaultChecked={checked("time_switch_enabled", switchEnabled)}
          className="mt-0.5 size-4 accent-primary"
        />
        <span>
          <span className="font-medium">{t.switch}</span>
          <span className="block text-muted-foreground">{t.switchHint}</span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          key={`c-${!!v}`}
          type="checkbox"
          name="time_calendar_enabled"
          defaultChecked={checked("time_calendar_enabled", calendarEnabled)}
          className="mt-0.5 size-4 accent-primary"
        />
        <span>
          <span className="font-medium">{t.calendar}</span>
          <span className="block text-muted-foreground">{t.calendarHint}</span>
        </span>
      </label>
      <label className="flex items-start gap-2 text-sm">
        <input
          key={`r-${!!v}`}
          type="checkbox"
          name="time_reason_required"
          defaultChecked={checked("time_reason_required", reasonRequired)}
          className="mt-0.5 size-4 accent-primary"
        />
        <span>
          <span className="font-medium">{t.reasonRequired}</span>
          <span className="block text-muted-foreground">{t.reasonRequiredHint}</span>
        </span>
      </label>
      <Field
        label={t.description}
        htmlFor="time_description"
        error={state.errors?.time_description}
        className="max-w-xs"
      >
        <NativeSelect
          key={`d-${!!v}`}
          id="time_description"
          name="time_description"
          defaultValue={(v?.time_description as string | undefined) ?? description}
        >
          {DESCRIPTION_MODES.map((m) => (
            <option key={m} value={m}>
              {t.descriptionModes[m]}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <SubmitButton variant="outline" className="justify-self-start">
        {t.save}
      </SubmitButton>
    </form>
  );
}
