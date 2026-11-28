import { da } from "@/lib/i18n/da";
import { addDays, isoWeekday, todayIn, type IsoDate } from "./civil-date";

/** A published shift as the wall display shows it (no other personal data). */
export type WallShift = {
  id: string;
  start_at: string;
  end_at: string;
  first_name: string | null;
  last_name: string | null;
  label: string | null;
};

/** First name and the first letter of the last name; a shift without an employee is open. */
export function wallName(first: string | null, last: string | null): string {
  if (!first) return da.wall.openShift;
  const initial = (last ?? "").trim().charAt(0);
  return initial ? `${first} ${initial.toUpperCase()}.` : first;
}

const byStart = (a: WallShift, b: WallShift) => a.start_at.localeCompare(b.start_at);

/** Today in the organization's time zone: on shift now, later today, and done. */
export function dayBoard(shifts: WallShift[], now: Date, timeZone: string) {
  const today = todayIn(timeZone, now);
  const t = now.toISOString();
  const sorted = [...shifts].sort(byStart);
  const startsToday = (x: WallShift) => todayIn(timeZone, new Date(x.start_at)) === today;
  const nowOn = sorted.filter((x) => x.start_at <= t && x.end_at > t);
  const later = sorted.filter((x) => x.start_at > t && startsToday(x));
  const done = sorted.filter((x) => x.end_at <= t && startsToday(x));
  return {
    today,
    now: nowOn,
    later,
    done,
    openCount: [...nowOn, ...later].filter((x) => !x.first_name).length,
  };
}

/** Monday to Sunday of the current week, each day's shifts in start order. */
export function weekBoard(shifts: WallShift[], now: Date, timeZone: string) {
  const today = todayIn(timeZone, now);
  const monday = addDays(today, 1 - isoWeekday(today));
  const sorted = [...shifts].sort(byStart);
  return Array.from({ length: 7 }, (_, i) => {
    const date: IsoDate = addDays(monday, i);
    return {
      date,
      isToday: date === today,
      shifts: sorted.filter((x) => todayIn(timeZone, new Date(x.start_at)) === date),
    };
  });
}
