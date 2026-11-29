"use client";
import { useActionState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Field, FormMessage, SubmitButton, fieldProps } from "@/components/form";
import { addStaffingNeedAction, removeStaffingNeedAction } from "@/lib/actions/staffing";
import { initialActionState } from "@/lib/actions/state";
import { da } from "@/lib/i18n/da";

export function AddStaffingNeed({ departmentId }: { departmentId: string }) {
  const [state, action] = useActionState(addStaffingNeedAction, initialActionState);
  const t = da.staffing;
  return (
    <form action={action} className="grid gap-3" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="department_id" value={departmentId} />
      <Field label={t.weekday} htmlFor="weekday" error={state.errors?.weekday}>
        <NativeSelect id="weekday" name="weekday" defaultValue={state.values?.weekday ?? "1"}>
          {t.weekdays.map((d, i) => (
            <option key={d} value={i + 1}>
              {d}
            </option>
          ))}
        </NativeSelect>
      </Field>
      <div className="grid grid-cols-3 gap-3">
        <Field label={t.from} htmlFor="start_time" error={state.errors?.start_time}>
          <Input type="time" {...fieldProps("start_time", state, "08:00")} />
        </Field>
        <Field label={t.to} htmlFor="end_time" error={state.errors?.end_time}>
          <Input type="time" {...fieldProps("end_time", state, "16:00")} />
        </Field>
        <Field label={t.required} htmlFor="required" error={state.errors?.required}>
          <Input type="number" min={1} max={200} {...fieldProps("required", state, "1")} />
        </Field>
      </div>
      <SubmitButton className="justify-self-start">{t.add}</SubmitButton>
    </form>
  );
}

export function RemoveStaffingNeed({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      aria-label={da.staffing.remove}
      disabled={pending}
      onClick={() => start(() => removeStaffingNeedAction(id))}
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Trash2 aria-hidden />}
    </Button>
  );
}
