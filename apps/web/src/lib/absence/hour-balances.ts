import "server-only";
import type { AppContext } from "@/lib/auth";
import type { createClient } from "@/lib/supabase/server";
import { hourBalance } from "@/lib/domain/hour-balance";
import { loadAbsenceExportRows } from "@/lib/payroll/absence-lines";

type Client = Awaited<ReturnType<typeof createClient>>;

export type HourBalanceRow = {
  id: string;
  name: string;
  earned: number;
  adjusted: number;
  used: number;
  balance: number;
};

/**
 * The employee's hour balances (Timesaldi): time off earned on the latest pay
 * runs, adjustments, and approved absence of the account's type. RLS decides
 * what the user may read; without access the parts simply count as zero.
 */
export async function loadHourBalances(
  supabase: Client,
  ctx: AppContext,
  employee: { id: string; name: string; number: string },
  today: string,
): Promise<HourBalanceRow[]> {
  const { data: accounts } = await supabase
    .from("hour_account")
    .select("id, name, pay_codes, absence_type")
    .eq("organization_id", ctx.organization.id)
    .is("archived_at", null)
    .order("name");
  if (!accounts?.length) return [];
  const [{ data: runs }, { data: postings }, used] = await Promise.all([
    supabase.from("pay_run").select("id").eq("employee_id", employee.id).is("superseded_at", null),
    supabase.from("hour_posting").select("account_id, minutes").eq("employee_id", employee.id),
    accounts.some((a) => a.absence_type)
      ? loadAbsenceExportRows(supabase, ctx, [employee], { start: "2000-01-01", end: today })
      : Promise.resolve([]),
  ]);
  const runIds = (runs ?? []).map((r) => r.id);
  const { data: lines } = runIds.length
    ? await supabase
        .from("pay_line")
        .select("pay_code, quantity_minutes")
        .in("pay_run_id", runIds)
        .eq("unit", "time_off_minutes")
    : { data: [] };
  const earned = (lines ?? []).map((l) => ({ payCode: l.pay_code, minutes: l.quantity_minutes }));
  const usedRows = used.map((u) => ({ code: u.payCode, minutes: u.quantityMinutes }));
  return accounts.map((a) => ({
    id: a.id,
    name: a.name,
    ...hourBalance(a, {
      earned,
      adjustments: (postings ?? []).filter((p) => p.account_id === a.id).map((p) => p.minutes),
      used: usedRows,
    }),
  }));
}
