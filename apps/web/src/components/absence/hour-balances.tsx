"use client";
import { useActionState, useTransition } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Field, FormMessage, SubmitButton, fieldProps } from "@/components/form";
import {
  adjustHourBalanceAction,
  archiveHourAccountAction,
  createHourAccountAction,
} from "@/lib/actions/hour-balances";
import { initialActionState } from "@/lib/actions/state";
import { formatHours } from "@/lib/domain/numbers";
import type { HourBalanceRow } from "@/lib/absence/hour-balances";
import { da } from "@/lib/i18n/da";
import { cn } from "@/lib/utils";

/** The balances as a small table: earned, adjusted, used, balance (hours). */
export function HourBalanceTable({ rows }: { rows: HourBalanceRow[] }) {
  const t = da.hourBalances;
  const h = (m: number) => t.hours(formatHours(m));
  return (
    <div
      className="overflow-x-auto"
      tabIndex={0}
      role="region"
      aria-label={t.title}
      data-testid="hour-balances"
    >
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b text-left text-muted-foreground">
            <th className="py-1.5 font-medium">{t.account}</th>
            <th className="py-1.5 text-right font-medium">{t.earned}</th>
            <th className="py-1.5 text-right font-medium">{t.adjusted}</th>
            <th className="py-1.5 text-right font-medium">{t.used}</th>
            <th className="py-1.5 text-right font-medium">{t.balance}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} className="border-b last:border-0">
              <th scope="row" className="py-1.5 text-left font-medium">
                {r.name}
              </th>
              <td className="py-1.5 text-right tabular">{h(r.earned)}</td>
              <td className="py-1.5 text-right tabular">{h(r.adjusted)}</td>
              <td className="py-1.5 text-right tabular">{h(r.used)}</td>
              <td
                className={cn(
                  "py-1.5 text-right font-semibold tabular",
                  r.balance < 0 && "text-destructive",
                )}
              >
                {h(r.balance)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function AdjustHourBalance({
  employeeId,
  accounts,
}: {
  employeeId: string;
  accounts: { id: string; name: string }[];
}) {
  const [state, action] = useActionState(adjustHourBalanceAction, initialActionState);
  const t = da.hourBalances;
  return (
    <form action={action} className="grid gap-3 border-t pt-4" noValidate>
      <h3 className="font-semibold">{t.adjust}</h3>
      <FormMessage state={state} />
      <input type="hidden" name="employee_id" value={employeeId} />
      <div className="grid gap-3 sm:grid-cols-2">
        <Field label={t.account} htmlFor="account_id">
          <NativeSelect id="account_id" name="account_id">
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </NativeSelect>
        </Field>
        <Field label={t.adjustHours} htmlFor="hours" error={state.errors?.hours}>
          <Input inputMode="decimal" {...fieldProps("hours", state)} />
        </Field>
      </div>
      <Field label={t.adjustNote} htmlFor="note" error={state.errors?.note}>
        <Input {...fieldProps("note", state)} />
      </Field>
      <SubmitButton variant="outline" className="justify-self-start">
        {t.saveAdjustment}
      </SubmitButton>
    </form>
  );
}

/** Opsætning: the organization's hour accounts. */
export function HourAccounts({
  accounts,
}: {
  accounts: { id: string; name: string; pay_codes: string[]; absence_type: string | null }[];
}) {
  const [state, action] = useActionState(createHourAccountAction, initialActionState);
  const [pending, start] = useTransition();
  const t = da.hourBalances;
  return (
    <div className="grid gap-4">
      {accounts.length ? (
        <ul className="grid gap-2">
          {accounts.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-lg border p-3 text-sm">
              <div className="min-w-0 flex-1">
                <p className="font-medium">{a.name}</p>
                <p className="text-muted-foreground">
                  {[a.pay_codes.join(", "), a.absence_type].filter(Boolean).join(" · ") || "–"}
                </p>
              </div>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`${t.remove}: ${a.name}`}
                disabled={pending}
                onClick={() => start(() => archiveHourAccountAction(a.id))}
              >
                {pending ? (
                  <Loader2 className="animate-spin" aria-hidden />
                ) : (
                  <Trash2 aria-hidden />
                )}
              </Button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="text-sm text-muted-foreground">{t.empty}</p>
      )}
      <form action={action} className="grid gap-3" noValidate>
        <FormMessage state={state} />
        <Field label={t.name} htmlFor="hour-account-name" error={state.errors?.name}>
          <Input id="hour-account-name" name="name" defaultValue={state.values?.name ?? ""} />
        </Field>
        <Field label={t.payCodes} htmlFor="pay_codes">
          <Input {...fieldProps("pay_codes", state)} />
        </Field>
        <Field label={t.absenceType} htmlFor="absence_type">
          <Input {...fieldProps("absence_type", state)} />
        </Field>
        <SubmitButton variant="outline" className="justify-self-start">
          {t.create}
        </SubmitButton>
      </form>
    </div>
  );
}
