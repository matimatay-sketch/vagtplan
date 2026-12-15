"use client";
import { useActionState } from "react";
import { FormMessage, SubmitButton } from "@/components/form";
import { HelpTip } from "@/components/help/help";
import { saveReleaseMinDaysAction, setEmployeeOptionAction } from "@/lib/actions/workplaces";
import { Field } from "@/components/form";
import { Input } from "@/components/ui/input";
import { initialActionState } from "@/lib/actions/state";
import type { EmployeeOption } from "@/lib/forms/employee-options";
import { da } from "@/lib/i18n/da";

const t = da.employeeOptions;

const LABELS: Record<EmployeeOption, [string, string]> = {
  availability_enabled: [t.wishes, t.wishesHelp],
  geofence_enabled: [t.geofence, t.geofenceHelp],
  quick_actions_enabled: [t.quickActions, t.quickActionsHelp],
  notification_bell_enabled: [t.bell, t.bellHelp],
  mileage_routing_enabled: [t.routing, t.routingHelp],
};

/** One organization-wide option for the employees, switched on or off. */
export function EmployeeOptionToggle({
  option,
  enabled,
  children,
}: {
  option: EmployeeOption;
  enabled: boolean;
  children?: React.ReactNode;
}) {
  const [state, action] = useActionState(setEmployeeOptionAction, initialActionState);
  const [label, help] = LABELS[option];
  return (
    <div className="grid gap-2" data-testid={`option-${option}`}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span className="font-medium">
          {label}
          <HelpTip>{help}</HelpTip>
        </span>
        <span
          className={enabled ? "text-success" : "text-muted-foreground"}
          data-testid={`option-${option}-status`}
        >
          {enabled ? t.on : t.off}
        </span>
        <form action={action}>
          <input type="hidden" name="option" value={option} />
          <input type="hidden" name="enabled" value={String(!enabled)} />
          <SubmitButton
            variant="outline"
            size="sm"
            aria-label={`${enabled ? t.turnOff : t.turnOn}: ${label}`}
          >
            {enabled ? t.turnOff : t.turnOn}
          </SubmitButton>
        </form>
        {children}
      </div>
      {state.ok ? null : <FormMessage state={state} />}
    </div>
  );
}

/** "Ingen frigivelse inden for … dage før vagten". */
export function ReleaseMinDaysForm({ days }: { days: number }) {
  const [state, action] = useActionState(saveReleaseMinDaysAction, initialActionState);
  return (
    <form action={action} className="flex flex-wrap items-end gap-3" noValidate>
      <Field
        label={da.shiftRequests.minDays}
        htmlFor="release_min_days"
        error={state.errors?.release_min_days}
        help={da.shiftRequests.minDaysHelp}
      >
        <Input
          id="release_min_days"
          name="release_min_days"
          type="number"
          min={0}
          max={60}
          className="w-24"
          defaultValue={days}
        />
      </Field>
      <SubmitButton variant="outline">{da.shiftRequests.saveMinDays}</SubmitButton>
      {state.ok ? <span className="text-sm text-muted-foreground">{da.common.saved}</span> : null}
    </form>
  );
}
