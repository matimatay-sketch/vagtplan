"use client";
import Link from "next/link";
import { useState } from "react";
import { daypartOf } from "@/lib/domain/daypart";
import { shiftsOn, type StripDay } from "@/lib/domain/my-day";
import { localParts, timeRange } from "@/lib/domain/schedule-time";
import { formatDate } from "@/lib/format";
import { cn } from "@/lib/utils";
import { da } from "@/lib/i18n/da";

type WeekShift = { start_at: string; end_at: string; label: string | null };

/**
 * "Min dag": the week as a strip of days with a dot per shift. Without a
 * chosen day the list shows the next shifts; tapping a day shows that day.
 */
export function MyWeek({
  days,
  shifts,
  upcoming,
  today,
}: {
  days: StripDay[];
  /** Own shifts of the week (for the chosen day). */
  shifts: WeekShift[];
  /** The next own shifts. */
  upcoming: WeekShift[];
  today: string;
}) {
  const [chosen, setChosen] = useState<string | null>(null);
  const t = da.myDay;
  const list = chosen ? shiftsOn(shifts, chosen) : upcoming;
  return (
    <div className="grid gap-3">
      <div
        role="group"
        aria-label={t.weekLabel}
        className="grid grid-cols-7 gap-1"
        data-testid="week-strip"
      >
        {days.map((d) => {
          const own = shiftsOn(shifts, d.date);
          const selected = chosen === d.date;
          return (
            <button
              key={d.date}
              type="button"
              aria-pressed={selected}
              aria-label={`${formatDate(d.date)}${d.shifts ? `, ${t.shiftsOn(d.shifts)}` : ""}`}
              onClick={() => setChosen(selected ? null : d.date)}
              data-date={d.date}
              data-shifts={d.shifts}
              className={cn(
                "grid min-h-11 justify-items-center gap-0.5 rounded-xl py-2 transition-colors",
                selected
                  ? "bg-primary text-primary-foreground"
                  : d.isToday
                    ? "bg-secondary ring-1 ring-primary/40 ring-inset"
                    : "hover:bg-muted",
              )}
            >
              <span
                className={cn(
                  "text-[11px] font-medium",
                  selected ? "text-primary-foreground/80" : "text-muted-foreground",
                )}
              >
                {t.weekdayShort[d.weekday - 1]}
              </span>
              <span className="font-display text-lg leading-none font-semibold tabular">
                {d.day}
              </span>
              <span className="flex h-1.5 gap-0.5" aria-hidden>
                {own.slice(0, 3).map((s) => (
                  <span
                    key={s.start_at}
                    data-daypart={daypartOf(s.start_at)}
                    className={cn(
                      "size-1.5 rounded-full",
                      selected ? "bg-primary-foreground" : "bg-(color:--dp)",
                    )}
                  />
                ))}
              </span>
            </button>
          );
        })}
      </div>
      <div className="grid gap-2 text-sm" aria-live="polite" data-testid="week-list">
        {chosen ? (
          <p className="font-medium capitalize">
            {chosen === today ? da.dashboard.today : formatDate(chosen)}
          </p>
        ) : null}
        {list.length === 0 ? (
          <p className="text-muted-foreground">
            {chosen ? t.noShiftsOn : da.dashboard.noShifts}{" "}
            <Link href="/min-vagtplan" className="text-primary underline-offset-4 hover:underline">
              {da.dashboard.seeSchedule}
            </Link>
          </p>
        ) : (
          list.map((p) => (
            <Link
              key={p.start_at}
              href="/min-vagtplan"
              data-daypart={daypartOf(p.start_at)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-lg border-l-4 border-l-(color:--dp) bg-(color:--dp-surface) px-3 py-2 hover:brightness-[0.97]"
            >
              <span className="capitalize tabular">
                {localParts(p.start_at).date === today
                  ? da.dashboard.today
                  : formatDate(localParts(p.start_at).date)}
              </span>
              <span className="font-medium tabular">
                {timeRange(p.start_at, p.end_at)}
                {p.label ? ` · ${p.label}` : ""}
              </span>
            </Link>
          ))
        )}
      </div>
    </div>
  );
}
