import { addDays, isoWeekday, parseIsoDate, type IsoDate } from "./civil-date";
import { localParts } from "./schedule-time";

export type StripDay = {
  date: IsoDate;
  /** 1 = Monday … 7 = Sunday. */
  weekday: number;
  day: number;
  isToday: boolean;
  /** Own shifts starting that day (Copenhagen time). */
  shifts: number;
};

/** "Min dag": Monday to Sunday of the week holding `today`, with the number of shifts per day. */
export function weekStrip(today: IsoDate, shiftStarts: readonly string[]): StripDay[] {
  const monday = addDays(today, 1 - isoWeekday(today));
  const perDay = new Map<string, number>();
  for (const s of shiftStarts) {
    const d = localParts(s).date;
    perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  return Array.from({ length: 7 }, (_, i) => {
    const date = addDays(monday, i);
    return {
      date,
      weekday: i + 1,
      day: parseIsoDate(date).d,
      isToday: date === today,
      shifts: perDay.get(date) ?? 0,
    };
  });
}

/** The shifts starting on a Copenhagen date, earliest first. */
export function shiftsOn<T extends { start_at: string }>(shifts: readonly T[], date: IsoDate): T[] {
  return shifts
    .filter((s) => localParts(s.start_at).date === date)
    .sort((a, b) => a.start_at.localeCompare(b.start_at));
}
