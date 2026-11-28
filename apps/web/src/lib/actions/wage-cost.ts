"use server";
import { z } from "zod";
import { canIn, requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, isValidIsoDate } from "@/lib/domain/civil-date";
import { zonedTime } from "@/lib/domain/schedule-time";
import { costByDay } from "@/lib/domain/wage-cost";
import { calculateEmployee } from "@/lib/payroll/calculate";
import { da } from "@/lib/i18n/da";

export type WageCostEstimate = {
  totalOre: number;
  byDay: Record<string, number>;
  withoutDayOre: number;
  employees: number;
  /** Employees with shifts but no contract or agreement for the week (not priced). */
  missing: number;
};

/**
 * Estimated wage cost of the department's planned week, drafts included: the
 * same pay calculation as payroll, run on the shifts instead of registered
 * time. Needs payroll.view on the department, as amounts are pay data.
 */
export async function estimateWageCostAction(
  departmentId: string,
  weekStart: string,
): Promise<WageCostEstimate | { error: string }> {
  const ctx = await requireContext(["schedule.view", "schedule.manage"]);
  if (!z.guid().safeParse(departmentId).success || !isValidIsoDate(weekStart))
    return { error: da.common.unknownError };
  if (!canIn(ctx, "payroll.view", departmentId)) return { error: da.common.notAllowed };
  const supabase = await createClient();
  const { data: shifts } = await supabase
    .from("shift")
    .select("employee_id")
    .eq("department_id", departmentId)
    .is("archived_at", null)
    .not("employee_id", "is", null)
    .gte("start_at", new Date(zonedTime(weekStart)).toISOString())
    .lt("start_at", new Date(zonedTime(addDays(weekStart, 7))).toISOString());
  const ids = [...new Set((shifts ?? []).map((s) => s.employee_id!))];
  const lines: { amountOre: number; intervals: { minutes: number; start?: string }[] }[] = [];
  let missing = 0;
  for (const id of ids) {
    try {
      const calc = await calculateEmployee(
        supabase,
        ctx,
        { start: weekStart, end: addDays(weekStart, 6) },
        id,
        { plannedInDepartment: departmentId },
      );
      if (!calc) {
        missing += 1;
        continue;
      }
      for (const l of calc.result.lines)
        lines.push({ amountOre: l.amountOre, intervals: l.explanation.intervals });
    } catch {
      missing += 1;
    }
  }
  return {
    ...costByDay(lines, ctx.organization.timezone),
    employees: ids.length - missing,
    missing,
  };
}
