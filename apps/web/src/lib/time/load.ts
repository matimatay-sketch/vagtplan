import "server-only";
import {
  dailyWorkingMinutes,
  roundRegistrations,
  shiftsToIntervals,
  validateSchedule,
  type Violation,
} from "@vagtplan/rules-engine";
import type { createClient } from "@/lib/supabase/server";
import type { AppContext } from "@/lib/auth";
import { addDays, type IsoDate } from "@/lib/domain/civil-date";
import { localParts, zonedTime } from "@/lib/domain/schedule-time";
import type { DbBreak } from "@/lib/domain/breaks";
import type { ProjectAllocation } from "@/lib/domain/projects";
import type { PostingAllocation } from "@/lib/domain/posting";
import {
  EMPLOYEE_ENGINE_SELECT,
  engineInputFor,
  loadAgreements,
  type EmployeeEngineRow,
} from "@/lib/engine";
import { loadOrganizationSettings } from "@/lib/schedule/validate-week";
import { organizationLayerFrom } from "@/lib/schedule/rule-handling";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Rest and daily rules look back this far into earlier registrations. */
const HISTORY_DAYS = 14;

export type TimeRow = {
  kind: "entry" | "missing";
  entryId: string | null;
  shiftId: string | null;
  employeeId: string;
  employeeName: string;
  employeeNumber: string;
  departmentId: string;
  departmentName: string;
  /** Local start date. */
  date: IsoDate;
  start: string;
  end: string | null;
  breaks: DbBreak[];
  projectAllocations: ProjectAllocation[];
  postingAllocations: PostingAllocation[];
  /** Supplements added to the registration (approved together with it). */
  supplementTypeIds: string[];
  status: "open" | "pending" | "approved" | null;
  source: "stamp" | "planned" | "manual" | null;
  deviationReason: string | null;
  note: string | null;
  /** What the employee worked on. */
  description: string | null;
  offline: boolean;
  approvedAt: string | null;
  approvedBy: string | null;
  version: number;
  isMine: boolean;
  plan: { start: string; end: string; breaks: DbBreak[] } | null;
  /** Work, on-call or a call-out (tilkald). */
  workKind: "work" | "on_call" | "call_out";
  /** Deviation reasons chosen for the start and the end. */
  startReasonId: string | null;
  endReasonId: string | null;
  /** Names of the chosen reasons (start, end), for display. */
  reasonNames: string[];
  /** Where it was stamped in and out (workplace and distance), when the organization checks it. */
  stampPlaces: { at: "in" | "out"; workplace: string; distanceM: number }[];
  /** Closed by the automatic stamp-out (the end is the plan or the limit). */
  autoClosed: boolean;
  /** Times after the agreement's rounding (null while open). */
  settled: { start: string; end: string } | null;
  violations: Violation[];
};

export type TimeOverview = {
  rows: TimeRow[];
  /** employeeId → local date → working minutes (the legal daily total). */
  daily: Record<string, Record<IsoDate, number>>;
  /** Employees whose contract exempts them from registration (on `to`). */
  exempt: Set<string>;
};

type RpcRow = {
  row_kind: string;
  entry_id: string | null;
  shift_id: string | null;
  employee_id: string;
  employee_name: string;
  employee_number: string;
  department_id: string;
  department_name: string;
  start_at: string;
  end_at: string | null;
  breaks: unknown;
  project_allocations: unknown;
  posting_allocations: unknown;
  status: TimeRow["status"];
  source: TimeRow["source"];
  deviation_reason: string | null;
  note: string | null;
  offline: boolean;
  approved_at: string | null;
  approved_by_email: string | null;
  version: number;
  is_mine: boolean;
  plan_start: string | null;
  plan_end: string | null;
  plan_breaks: unknown;
  kind: "work" | "on_call" | "call_out" | null;
  supplement_type_ids: string[] | null;
};

const engineBreaks = (b: DbBreak[]) =>
  b.map((x) => ({ start: x.start_at, minutes: x.minutes, paid: x.paid }));

/**
 * Registrations (and missing ones) between two local dates, with the legal
 * daily totals, the settled (rounded) times and rule violations in the actual
 * time. Visibility follows the database (own time, or time.* permissions).
 */
export async function loadTimeOverview(
  supabase: Client,
  ctx: AppContext,
  opts: { from: IsoDate; to: IsoDate; departmentId?: string | null; onlyMine?: boolean },
): Promise<TimeOverview> {
  const historyFrom = addDays(opts.from, -HISTORY_DAYS);
  const { data, error } = await supabase.rpc("time_overview", {
    p_from: new Date(zonedTime(historyFrom)).toISOString(),
    p_to: new Date(zonedTime(addDays(opts.to, 1))).toISOString(),
  });
  if (error) throw error;
  const all = ((data ?? []) as unknown as RpcRow[])
    .filter((r) => !opts.onlyMine || r.is_mine)
    .filter((r) => !opts.departmentId || r.department_id === opts.departmentId)
    .map(
      (
        r,
      ): Omit<
        TimeRow,
        | "settled"
        | "violations"
        | "startReasonId"
        | "endReasonId"
        | "reasonNames"
        | "stampPlaces"
        | "autoClosed"
        | "description"
      > => ({
        kind: r.row_kind === "missing" ? "missing" : "entry",
        entryId: r.entry_id,
        shiftId: r.shift_id,
        employeeId: r.employee_id,
        employeeName: r.employee_name,
        employeeNumber: r.employee_number,
        departmentId: r.department_id,
        departmentName: r.department_name,
        date: localParts(r.start_at).date,
        start: r.start_at,
        end: r.end_at,
        breaks: (r.breaks ?? []) as DbBreak[],
        projectAllocations: (r.project_allocations ?? []) as ProjectAllocation[],
        postingAllocations: (r.posting_allocations ?? []) as PostingAllocation[],
        supplementTypeIds: r.supplement_type_ids ?? [],
        status: r.status,
        source: r.source,
        deviationReason: r.deviation_reason,
        note: r.note,
        offline: r.offline,
        approvedAt: r.approved_at,
        approvedBy: r.approved_by_email,
        version: r.version,
        isMine: r.is_mine,
        plan:
          r.plan_start && r.plan_end
            ? { start: r.plan_start, end: r.plan_end, breaks: (r.plan_breaks ?? []) as DbBreak[] }
            : null,
        workKind: r.kind ?? "work",
      }),
    );

  const employeeIds = [...new Set(all.map((r) => r.employeeId))];
  const [agreements, settings, { data: employees }] = await Promise.all([
    loadAgreements(supabase),
    loadOrganizationSettings(supabase, ctx.organization.id),
    employeeIds.length
      ? supabase
          .from("employee")
          .select(
            `${EMPLOYEE_ENGINE_SELECT}, exemptions:contract (exempt_from_registration, valid_from, valid_to)`,
          )
          .in("id", employeeIds)
      : Promise.resolve({ data: [] }),
  ]);

  const settledById = new Map<string, { start: string; end: string }>();
  const violationsById = new Map<string, Violation[]>();
  const daily: TimeOverview["daily"] = {};
  const exempt = new Set<string>();

  type Row = EmployeeEngineRow & {
    exemptions: {
      exempt_from_registration: boolean;
      valid_from: string;
      valid_to: string | null;
    }[];
  };
  for (const e of (employees ?? []) as unknown as Row[]) {
    if (
      e.exemptions.some(
        (c) =>
          c.exempt_from_registration &&
          c.valid_from <= opts.to &&
          (c.valid_to === null || c.valid_to >= opts.to),
      )
    )
      exempt.add(e.id);
    const input = {
      ...engineInputFor(e, agreements, ctx.organization.timezone),
      organizationLayer: organizationLayerFrom(settings),
    };
    if (input.contracts.length === 0) continue;
    const closed = all.filter((r) => r.employeeId === e.id && r.kind === "entry" && r.end);
    const intervals = shiftsToIntervals(
      closed.map((r) => ({
        id: r.entryId!,
        start: r.start,
        end: r.end!,
        breaks: engineBreaks(r.breaks),
      })),
    ).map((i, k) => ({
      ...i,
      kind: closed[k]!.workKind,
      plannedShiftId: closed[k]!.plan ? closed[k]!.shiftId : null,
    }));
    const planned = closed.flatMap((r) =>
      r.plan && r.shiftId ? [{ id: r.shiftId, start: r.plan.start, end: r.plan.end }] : [],
    );
    try {
      for (const s of roundRegistrations({ ...input, worked: intervals, planned }))
        settledById.set(s.id, { start: s.start, end: s.end });
      daily[e.id] = dailyWorkingMinutes({ ...input, intervals });
      const { violations } = validateSchedule({
        ...input,
        intervals,
        from: opts.from,
        to: opts.to,
        context: "time",
      });
      for (const v of violations)
        for (const id of v.intervalIds)
          violationsById.set(id, [...(violationsById.get(id) ?? []), v]);
    } catch {
      // No agreement in force for part of the period: show the raw registrations.
    }
  }

  const shown = all.filter((r) => r.date >= opts.from);
  // Deviation reasons (not in time_overview): read with the same row access.
  const entryIds = shown.flatMap((r) => (r.entryId ? [r.entryId] : []));
  const reasonsById = new Map<
    string,
    {
      start_reason_id: string | null;
      end_reason_id: string | null;
      start_reason: { name: string } | null;
      end_reason: { name: string } | null;
      start_distance_m: number | null;
      end_distance_m: number | null;
      start_workplace: { name: string } | null;
      end_workplace: { name: string } | null;
      auto_closed: boolean;
      description: string | null;
    }
  >();
  // In chunks, so a long period does not make the request URL too long.
  for (let i = 0; i < entryIds.length; i += 150) {
    const { data } = await supabase
      .from("time_entry")
      .select(
        "id, start_reason_id, end_reason_id, start_reason:deviation_reason!time_entry_start_reason_fk (name), end_reason:deviation_reason!time_entry_end_reason_fk (name), start_distance_m, end_distance_m, start_workplace:workplace!time_entry_start_workplace_id_fkey (name), end_workplace:workplace!time_entry_end_workplace_id_fkey (name), auto_closed, description",
      )
      .in("id", entryIds.slice(i, i + 150))
      .or(
        "start_reason_id.not.is.null,end_reason_id.not.is.null,start_workplace_id.not.is.null,end_workplace_id.not.is.null,auto_closed.eq.true,description.not.is.null",
      );
    for (const x of data ?? []) reasonsById.set(x.id, x);
  }
  const rows = shown.map((r) => ({
    ...r,
    startReasonId: r.entryId ? (reasonsById.get(r.entryId)?.start_reason_id ?? null) : null,
    endReasonId: r.entryId ? (reasonsById.get(r.entryId)?.end_reason_id ?? null) : null,
    reasonNames: r.entryId
      ? [
          ...new Set(
            [
              reasonsById.get(r.entryId)?.start_reason?.name,
              reasonsById.get(r.entryId)?.end_reason?.name,
            ].filter((x): x is string => Boolean(x)),
          ),
        ]
      : [],
    autoClosed: r.entryId ? (reasonsById.get(r.entryId)?.auto_closed ?? false) : false,
    description: r.entryId ? (reasonsById.get(r.entryId)?.description ?? null) : null,
    stampPlaces: (() => {
      const x = r.entryId ? reasonsById.get(r.entryId) : undefined;
      if (!x) return [];
      return [
        x.start_workplace && x.start_distance_m !== null
          ? { at: "in" as const, workplace: x.start_workplace.name, distanceM: x.start_distance_m }
          : null,
        x.end_workplace && x.end_distance_m !== null
          ? { at: "out" as const, workplace: x.end_workplace.name, distanceM: x.end_distance_m }
          : null,
      ].filter((p) => p !== null);
    })(),
    settled: r.entryId ? (settledById.get(r.entryId) ?? null) : null,
    // Remarks are for the approver; the employee's own view shows only rule breaches.
    violations: r.entryId
      ? (violationsById.get(r.entryId) ?? []).filter(
          (v) => !opts.onlyMine || v.primitive !== "remark",
        )
      : [],
  }));
  return { rows, daily, exempt };
}
