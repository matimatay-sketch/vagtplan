"use client";
import { useActionState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { HelpTip } from "@/components/help/help";
import { Field, FormMessage, SubmitButton, fieldProps } from "@/components/form";
import { setExtraWorkAction } from "@/lib/actions/extra-work";
import { initialActionState } from "@/lib/actions/state";
import { da } from "@/lib/i18n/da";

export function ExtraWorkCard({
  wants,
  maxMinutes,
}: {
  wants: boolean;
  maxMinutes: number | null;
}) {
  const [state, action] = useActionState(setExtraWorkAction, initialActionState);
  const t = da.extraWork;
  return (
    <Card data-testid="extra-work-card">
      <CardHeader>
        <CardTitle>
          {t.title}
          <HelpTip>{t.help}</HelpTip>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form action={action} className="grid gap-3" noValidate>
          <FormMessage state={state} />
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="wants_extra_work"
              key={state.values ? "sent" : "initial"}
              defaultChecked={state.values ? state.values.wants_extra_work === "on" : wants}
              className="size-4 accent-primary"
            />
            {t.wants}
          </label>
          <Field
            label={t.maxHours}
            htmlFor="max_hours"
            error={state.errors?.max_hours}
            className="max-w-56"
          >
            <Input
              inputMode="decimal"
              {...fieldProps(
                "max_hours",
                state,
                maxMinutes ? String(maxMinutes / 60).replace(".", ",") : "",
              )}
            />
          </Field>
          <SubmitButton variant="outline" className="justify-self-start">
            {t.save}
          </SubmitButton>
        </form>
      </CardContent>
    </Card>
  );
}
