import type { StaffingNeed } from "@/lib/domain/staffing";
import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { AppContext } from "@/lib/auth";
import { addDays, type IsoDate } from "@/lib/domain/civil-date";
import { ageOn } from "@/lib/domain/age";
import { durationMinutes, zonedTime } from "@/lib/domain/schedule-time";
import { unpaidMinutes, type DbBreak, type TemplateBreak } from "@/lib/domain/breaks";
import {
  availablePosting,
  type PostingAllocation,
  type PostingDimension,
} from "@/lib/domain/posting";
import { loadPostingDimensions } from "@/lib/posting/load";
import { canInDepartment } from "@/lib/permissions";
import { absenceLabels, loadAgreements } from "@/lib/engine";
import { localParts } from "@/lib/domain/schedule-time";
import { da } from "@/lib/i18n/da";
import { departmentUsesWishes } from "@/lib/schedule/wishes";
import {
  effectivePercent,
  normDefaultsFrom,
  normMinutes,
  type NormDefaults,
} from "@/lib/domain/norm-percent";
import { validateWeek } from "./validate-week";

type Client = Awaited<ReturnType<typeof createClient>>;

export type BoardViolation = {
  code: string;
  severity: "BLOCKING" | "WARNING" | "INFO";
  message: string;
  date: IsoDate;
  handling: "block" | "allow";
};

export type BoardSupplementType = {
  id: string;
  name: string;
  amountType: "per_hour" | "fixed" | "percent";
  amount: number;
  /** "Gælder for": only employees on these agreements (empty = all). */
  agreementIds: string[];
};

export type BoardShift = {
  id: string;
  employeeId: string | null;
  start: string;
  end: string;
  breaks: DbBreak[];
  supplementTypeIds: string[];
  /** Competences the shift requires. */
  requiredCompetenceIds: string[];
  /** Names of required competences the employee lacks on the day (a warning on the card). */
  missingCompetences: string[];
  postingAllocations: PostingAllocation[];
  /** Set when the shift came from a proposal (AI or built-in). */
  proposalId: string | null;
  proposalSource: "assistant" | "auto" | null;
  label: string | null;
  kind: "work" | "on_call";
  /** Share counting towards the norm (null = the default for the kind). */
  normPercent: number | null;
  /** Use the share when pay finds overtime (null = the default for the kind). */
  normInPay: boolean | null;
  templateId: string | null;
  status: "draft" | "published";
  /** Published before, edited since. */
  changed: boolean;
  /** Archived but still published – disappears on next publish. */
  removed: boolean;
  violations: BoardViolation[];
  /** The employee has approved absence on the shift's date (vagten er udækket). */
  uncovered: boolean;
  /** The employee has reported that they cannot come (open afbud). */
  cancelled: boolean;
};

export type BoardEmployee = {
  id: string;
  name: string;
  young: boolean;
  weekMinutes: number;
  /** Contract norm for the week (prorated per day), null without contract access. */
  normMinutes: number | null;
  /** Agreement and local agreement of the contracts in the week (for "Gælder for"). */
  agreementIds: string[];
  /** Violations not tied to a single shift (weekly rest, averages …). */
  violations: BoardViolation[];
  /** The employee would like more shifts (and at most this many extra minutes a week). */
  extraWork: { maxMinutes: number | null } | null;
};

export type BoardAbsence = {
  id: string;
  employeeId: string;
  from: IsoDate;
  to: IsoDate;
  status: "requested" | "approved";
  label: string;
};

export type BoardAvailability = {
  id: string;
  employeeId: string;
  date: IsoDate;
  kind: "unavailable" | "available" | "wish_off" | "wish_work";
  from: string | null;
  to: string | null;
  note: string | null;
};

export type BoardTemplate = {
  id: string;
  name: string;
  start: string;
  end: string;
  breaks: TemplateBreak[];
  supplementTypeIds: string[];
  /** Competences the shift requires. */
  requiredCompetenceIds: string[];
  /** Default posting for the whole shift ({dimension id: value id}). */
  postingValues: Record<string, string>;
  label: string | null;
  kind: "work" | "on_call";
  normPercent: number | null;
  normInPay: boolean | null;
};

export type WeekBoard = {
  departmentId: string;
  weekStart: IsoDate;
  employees: BoardEmployee[];
  shifts: BoardShift[];
  availability: BoardAvailability[];
  /** Approved and requested absence in the week. */
  absences: BoardAbsence[];
  templates: BoardTemplate[];
  supplementTypes: BoardSupplementType[];
  /** The organization's competences (for "Kræver kompetencer"). */
  competences: { id: string; name: string }[];
  /** Posting dimensions with the values available in this department. */
  posting: PostingDimension[];
  /** The organization's norm percent defaults per shift kind. */
  normDefaults: NormDefaults;
  /** How many must be on duty, per weekday and window ("Bemanding"). */
  staffingNeeds: StaffingNeed[];
  pendingCount: number;
  canManage: boolean;
  canPublish: boolean;
};

export async function loadWeek(
  supabase: Client,
  ctx: AppContext,
  departmentId: string,
  weekStart: IsoDate,
): Promise<WeekBoard> {
  const from = new Date(zonedTime(weekStart)).toISOString();
  const to = new Date(zonedTime(addDays(weekStart, 7))).toISOString();
  const weekEnd = addDays(weekStart, 6);

  const [{ data: members }, { data: shifts }, { data: templates }] = await Promise.all([
    supabase
      .from("employee_department")
      .select(
        "employee:employee!employee_department_organization_id_employee_id_fkey (id, first_name, last_name, birth_date, archived_at, wants_extra_work, extra_work_max_minutes)",
      )
      .eq("department_id", departmentId),
    supabase
      .from("shift")
      .select(
        "id, employee_id, start_at, end_at, breaks, supplement_type_ids, required_competence_ids, posting_allocations, proposal_id, proposal:assistant_proposal!shift_proposal_fk (source), label, kind, norm_percent, norm_in_pay, status, published, archived_at, template_id",
      )
      .eq("department_id", departmentId)
      .lt("start_at", to)
      .gt("end_at", from)
      .order("start_at"),
    supabase
      .from("shift_template")
      .select(
        "id, name, start_time, end_time, breaks, supplement_type_ids, required_competence_ids, posting_values, label, kind, norm_percent, norm_in_pay, department_id",
      )
      .eq("organization_id", ctx.organization.id)
      .is("archived_at", null)
      .or(`department_id.is.null,department_id.eq.${departmentId}`)
      .order("start_time"),
  ]);

  const visibleShifts = (shifts ?? []).filter(
    (s) => s.archived_at === null || s.published !== null,
  );
  const employeeMap = new Map<
    string,
    {
      id: string;
      first_name: string;
      last_name: string;
      birth_date: string;
      wants_extra_work: boolean;
      extra_work_max_minutes: number | null;
    }
  >();
  for (const m of members ?? [])
    if (m.employee && !m.employee.archived_at) employeeMap.set(m.employee.id, m.employee);
  // Employees borrowed from other departments who have shifts here.
  const missing = visibleShifts
    .map((s) => s.employee_id)
    .filter((id): id is string => !!id && !employeeMap.has(id));
  if (missing.length) {
    const { data: extra } = await supabase
      .from("employee")
      .select("id, first_name, last_name, birth_date, wants_extra_work, extra_work_max_minutes")
      .in("id", missing);
    for (const e of extra ?? []) employeeMap.set(e.id, e);
  }
  const employeeIds = [...employeeMap.keys()];

  const usesWishes = await departmentUsesWishes(supabase, ctx.organization.id, departmentId);
  const [
    { data: availability },
    violations,
    { data: contracts },
    { data: supplementTypes },
    { data: absences },
    agreements,
    postingDimensions,
    { data: openCancellations },
    { data: settings },
  ] = await Promise.all([
    usesWishes
      ? supabase
          .from("availability")
          .select("id, employee_id, date, kind, from_time, to_time, note")
          .in(
            "employee_id",
            employeeIds.length ? employeeIds : ["00000000-0000-0000-0000-000000000000"],
          )
          .is("archived_at", null)
          .gte("date", weekStart)
          .lte("date", weekEnd)
      : Promise.resolve({ data: [] as never[] }),
    validateWeek(supabase, {
      organizationId: ctx.organization.id,
      employeeIds,
      weekStart,
      timezone: ctx.organization.timezone,
    }),
    supabase
      .from("contract")
      .select(
        "employee_id, valid_from, valid_to, weekly_norm_minutes, agreement_id, local_agreement_id",
      )
      .in(
        "employee_id",
        employeeIds.length ? employeeIds : ["00000000-0000-0000-0000-000000000000"],
      ),
    supabase
      .from("supplement_type")
      .select("id, name, amount_type, amount, department_ids, agreement_ids")
      .eq("organization_id", ctx.organization.id)
      .is("archived_at", null)
      .order("name"),
    supabase
      .from("absence")
      .select("id, employee_id, type_code, from_date, to_date, status")
      .in(
        "employee_id",
        employeeIds.length ? employeeIds : ["00000000-0000-0000-0000-000000000000"],
      )
      .in("status", ["requested", "approved"])
      .lte("from_date", weekEnd)
      .gte("to_date", weekStart),
    loadAgreements(supabase),
    loadPostingDimensions(supabase),
    supabase
      .from("shift_cancellation")
      .select("shift_id")
      .eq("department_id", departmentId)
      .eq("status", "open"),
    supabase
      .from("organization_settings")
      .select("norm_percent_work, norm_percent_on_call, norm_in_pay_work, norm_in_pay_on_call")
      .eq("organization_id", ctx.organization.id)
      .maybeSingle(),
  ]);
  const labels = absenceLabels(agreements.registry);
  const boardAbsences: BoardAbsence[] = (absences ?? []).map((a) => ({
    id: a.id,
    employeeId: a.employee_id,
    from: a.from_date,
    to: a.to_date,
    status: a.status as "requested" | "approved",
    label: labels.get(a.type_code) ?? da.absence.accounts[a.type_code] ?? a.type_code,
  }));
  const absentOn = (employeeId: string | null, iso: string) => {
    if (!employeeId) return false;
    const d = localParts(iso).date;
    return boardAbsences.some(
      (a) => a.employeeId === employeeId && a.status === "approved" && a.from <= d && d <= a.to,
    );
  };
  const weekDays = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const normFor = (employeeId: string): number | null => {
    const own = (contracts ?? []).filter((c) => c.employee_id === employeeId);
    if (own.length === 0) return null;
    const total = weekDays.reduce((sum, d) => {
      const c = own.find((x) => x.valid_from <= d && (x.valid_to === null || d <= x.valid_to));
      return sum + (c ? c.weekly_norm_minutes / 7 : 0);
    }, 0);
    return Math.round(total);
  };

  const shiftIds = new Set(visibleShifts.map((s) => s.id));
  const byShift = new Map<string, BoardViolation[]>();
  const byEmployee = new Map<string, BoardViolation[]>();
  for (const v of violations) {
    const bv: BoardViolation = {
      code: v.code,
      severity: v.severity,
      message: v.message,
      date: v.date,
      handling: v.handling,
    };
    const here = v.intervalIds.filter((id) => shiftIds.has(id));
    if (v.intervalIds.length > 0 && here.length === 0) {
      // Caused by shifts in another department: show on the employee.
      byEmployee.set(v.employeeId, [...(byEmployee.get(v.employeeId) ?? []), bv]);
    } else if (here.length > 0) {
      for (const id of here) byShift.set(id, [...(byShift.get(id) ?? []), bv]);
    } else {
      byEmployee.set(v.employeeId, [...(byEmployee.get(v.employeeId) ?? []), bv]);
    }
  }

  // Competences: the names, and what each employee holds (for the warning on the card).
  const [{ data: competenceRows }, { data: heldRows }, { data: needRows }] = await Promise.all([
    supabase
      .from("competence")
      .select("id, name, archived_at")
      .eq("organization_id", ctx.organization.id),
    supabase
      .from("employee_competence")
      .select("employee_id, competence_id, valid_from, valid_to")
      .in(
        "employee_id",
        employeeIds.length ? employeeIds : ["00000000-0000-0000-0000-000000000000"],
      )
      .is("archived_at", null),
    supabase
      .from("staffing_need")
      .select("id, weekday, start_time, end_time, required")
      .eq("department_id", departmentId)
      .is("archived_at", null),
  ]);
  const competenceName = new Map((competenceRows ?? []).map((c) => [c.id, c.name]));
  const missingFor = (employeeId: string | null, start: string, required: string[]) => {
    if (!employeeId || required.length === 0) return [];
    const day = localParts(start).date;
    return required
      .filter(
        (c) =>
          !(heldRows ?? []).some(
            (h) =>
              h.employee_id === employeeId &&
              h.competence_id === c &&
              h.valid_from <= day &&
              (h.valid_to === null || h.valid_to >= day),
          ),
      )
      .map((c) => competenceName.get(c) ?? "?");
  };

  const normDefaults = normDefaultsFrom(settings);
  const cancelledShifts = new Set((openCancellations ?? []).map((c) => c.shift_id));
  const boardShifts: BoardShift[] = visibleShifts.map((s) => ({
    id: s.id,
    employeeId: s.employee_id,
    start: s.start_at,
    end: s.end_at,
    breaks: s.breaks as unknown as DbBreak[],
    supplementTypeIds: s.supplement_type_ids,
    requiredCompetenceIds: s.required_competence_ids,
    missingCompetences: missingFor(s.employee_id, s.start_at, s.required_competence_ids),
    postingAllocations: s.posting_allocations as unknown as PostingAllocation[],
    proposalId: s.proposal_id,
    proposalSource: (s.proposal?.source as "assistant" | "auto" | undefined) ?? null,
    label: s.label,
    kind: s.kind,
    normPercent: s.norm_percent,
    normInPay: s.norm_in_pay,
    templateId: s.template_id,
    status: s.status,
    changed: s.status === "draft" && s.published !== null && s.archived_at === null,
    removed: s.archived_at !== null,
    violations: byShift.get(s.id) ?? [],
    uncovered:
      s.archived_at === null && (absentOn(s.employee_id, s.start_at) || cancelledShifts.has(s.id)),
    cancelled: s.archived_at === null && cancelledShifts.has(s.id),
  }));

  const employees: BoardEmployee[] = [...employeeMap.values()]
    .map((e) => ({
      id: e.id,
      name: `${e.first_name} ${e.last_name}`,
      young: ageOn(e.birth_date, weekStart) < 18 || ageOn(e.birth_date, weekEnd) < 18,
      extraWork: e.wants_extra_work ? { maxMinutes: e.extra_work_max_minutes } : null,
      // Each shift counts with its share of the norm (e.g. on-call at 33 %).
      weekMinutes: boardShifts
        .filter((s) => s.employeeId === e.id && !s.removed)
        .reduce(
          (sum, s) =>
            sum +
            normMinutes(
              durationMinutes(s.start, s.end, unpaidMinutes(s.breaks)),
              effectivePercent({ kind: s.kind, norm_percent: s.normPercent }, normDefaults),
            ),
          0,
        ),
      normMinutes: normFor(e.id),
      agreementIds: [
        ...new Set(
          (contracts ?? [])
            .filter(
              (c) =>
                c.employee_id === e.id &&
                c.valid_from <= weekDays[6]! &&
                (c.valid_to === null || c.valid_to >= weekDays[0]!),
            )
            .flatMap((c) => [c.agreement_id, c.local_agreement_id])
            .filter((x): x is string => !!x),
        ),
      ],
      violations: byEmployee.get(e.id) ?? [],
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "da"));

  return {
    departmentId,
    weekStart,
    employees,
    shifts: boardShifts,
    absences: boardAbsences,
    availability: (availability ?? []).map((a) => ({
      id: a.id,
      employeeId: a.employee_id,
      date: a.date,
      kind: a.kind,
      from: a.from_time?.slice(0, 5) ?? null,
      to: a.to_time?.slice(0, 5) ?? null,
      note: a.note,
    })),
    templates: (templates ?? []).map((t) => ({
      id: t.id,
      name: t.name,
      start: t.start_time.slice(0, 5),
      end: t.end_time.slice(0, 5),
      breaks: t.breaks as unknown as TemplateBreak[],
      supplementTypeIds: t.supplement_type_ids,
      requiredCompetenceIds: t.required_competence_ids,
      postingValues: (t.posting_values ?? {}) as Record<string, string>,
      label: t.label,
      kind: t.kind,
      normPercent: t.norm_percent,
      normInPay: t.norm_in_pay,
    })),
    staffingNeeds: needRows ?? [],
    competences: (competenceRows ?? [])
      .filter((c) => !c.archived_at)
      .map((c) => ({ id: c.id, name: c.name })),
    // Only the supplements of this department ("Gælder for").
    supplementTypes: (supplementTypes ?? [])
      .filter((t) => t.department_ids.length === 0 || t.department_ids.includes(departmentId))
      .map((t) => ({
        id: t.id,
        name: t.name,
        amountType: t.amount_type,
        amount: t.amount,
        agreementIds: t.agreement_ids,
      })),
    posting: availablePosting(postingDimensions, departmentId),
    normDefaults,
    pendingCount: (shifts ?? []).filter(
      (s) =>
        (s.archived_at === null && s.status === "draft") ||
        (s.archived_at !== null && s.published !== null),
    ).length,
    canManage: canInDepartment(
      ctx.permissions,
      "schedule.manage",
      departmentId,
      ctx.responsibleDepartmentIds,
    ),
    canPublish: canInDepartment(
      ctx.permissions,
      "schedule.publish",
      departmentId,
      ctx.responsibleDepartmentIds,
    ),
  };
}
