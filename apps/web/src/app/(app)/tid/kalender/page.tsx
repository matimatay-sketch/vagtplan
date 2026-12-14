import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { PageHeader, EmptyState } from "@/components/page-header";
import { Button } from "@/components/ui/button";
import { TimeCalendar } from "@/components/time/time-calendar";
import { requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { addDays, isValidIsoDate, todayIn } from "@/lib/domain/civil-date";
import { isoWeekNumber, weekDates, weekStartOf } from "@/lib/domain/schedule-time";
import { isPhoneRequest } from "@/lib/domain/device";
import { inScope, type Who } from "@/lib/domain/scope";
import { loadTimeOverview } from "@/lib/time/load";
import { loadSupplementOptions } from "@/lib/time/supplements";
import { loadPostingDimensions } from "@/lib/posting/load";
import { loadTimeTracking } from "@/lib/time/tracking";
import { loadDeviationContext } from "@/lib/time/deviation-context";
import { da } from "@/lib/i18n/da";

export const metadata: Metadata = { title: "Kalender" };

const NOBODY: Who = { departmentIds: null, agreementIds: null, groupId: undefined };

export default async function TimeCalendarPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const ctx = await requireContext();
  const t = da.timeCalendar;
  const supabase = await createClient();
  const tracking = await loadTimeTracking(supabase, ctx.organization.id);
  if (!ctx.employee || !tracking.calendarEnabled) {
    return (
      <>
        <PageHeader title={t.title} help={t.help} />
        <EmptyState>{ctx.employee ? t.off : da.common.notAllowed}</EmptyState>
      </>
    );
  }
  const employee = ctx.employee;
  const sp = await searchParams;
  const requested = typeof sp.uge === "string" ? sp.uge : "";
  const today = todayIn(ctx.organization.timezone);
  const weekStart = weekStartOf(isValidIsoDate(requested) ? requested : today);
  const dates = weekDates(weekStart);
  const [overview, posting, supplementOptions, deviation] = await Promise.all([
    loadTimeOverview(supabase, ctx, { from: weekStart, to: dates[6]!, onlyMine: true }),
    loadPostingDimensions(supabase),
    loadSupplementOptions(supabase, ctx.organization.id),
    loadDeviationContext(supabase, ctx.organization.id, [employee.id]),
  ]);
  const phone = isPhoneRequest(await headers());
  const href = (uge: string) => `/tid/kalender?uge=${uge}`;

  return (
    <>
      <PageHeader
        title={t.title}
        help={t.help}
        eyebrow={
          <Link href="/tid" className="underline-offset-4 hover:underline">
            {da.time.title}
          </Link>
        }
        actions={
          <div className="flex items-center gap-2">
            <span className="font-display text-sm font-medium tabular" data-testid="calendar-week">
              {t.week(isoWeekNumber(weekStart))}
            </span>
            <div className="flex items-center rounded-lg border bg-card p-0.5">
              <Button
                asChild
                variant="ghost"
                size="icon"
                className="size-8"
                aria-label={t.previous}
              >
                <Link href={href(addDays(weekStart, -7))}>
                  <ChevronLeft />
                </Link>
              </Button>
              <Button asChild variant="ghost" size="sm">
                <Link href={href(weekStartOf(today))}>{t.today}</Link>
              </Button>
              <Button asChild variant="ghost" size="icon" className="size-8" aria-label={t.next}>
                <Link href={href(addDays(weekStart, 7))}>
                  <ChevronRight />
                </Link>
              </Button>
            </div>
          </div>
        }
      />
      <TimeCalendar
        key={weekStart}
        rows={overview.rows.filter((r) => r.employeeId === employee.id)}
        dates={dates}
        today={today}
        phone={phone}
        daily={overview.daily[employee.id] ?? {}}
        employeeId={employee.id}
        posting={posting}
        supplements={{
          // The employee may only add supplements that apply to them ("Gælder for").
          options: supplementOptions.map((o) =>
            o.employeeSelectable && !inScope(o, deviation.who[employee.id] ?? NOBODY)
              ? { ...o, employeeSelectable: false }
              : o,
          ),
          chooseAll: false,
        }}
        deviation={deviation}
        descriptionMode={tracking.description}
      />
    </>
  );
}
