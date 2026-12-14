/**
 * The time calendar (Tid → Kalender): registrations as blocks on an hour grid
 * that can be drawn, moved and resized. Pure helpers shared by the server and
 * the browser. All wall-clock maths is in Europe/Copenhagen.
 */
import { addDays, diffDays, type IsoDate } from "./civil-date";
import { localParts, zonedTime } from "./schedule-time";
import type { DbBreak } from "./breaks";
import type { PostingAllocation } from "./posting";

export const DAY_MINUTES = 24 * 60;
/** Drawing, moving and resizing snap to this many minutes. */
export const SNAP_MINUTES = 15;

export const snap = (minutes: number, step = SNAP_MINUTES) => Math.round(minutes / step) * step;

const hhmm = (m: number) =>
  `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;

/** Local minute of the day (0–1439) of an instant. */
export function minuteOfDay(iso: string): number {
  const [h, m] = localParts(iso).time.split(":").map(Number) as [number, number];
  return h * 60 + m;
}

/** The instant of a local date and minute; minutes past midnight roll over to later days. */
export function atMinute(date: IsoDate, minute: number): string {
  const days = Math.floor(minute / DAY_MINUTES);
  const rest = minute - days * DAY_MINUTES;
  return new Date(zonedTime(addDays(date, days), hhmm(rest))).toISOString();
}

/** Moves an instant by whole days and minutes of wall-clock time (DST-safe). */
export function shiftWall(iso: string, days: number, minutes: number): string {
  return atMinute(addDays(localParts(iso).date, days), minuteOfDay(iso) + minutes);
}

/** A block's part on one day of the grid: minutes from local midnight (`to` up to 1440). */
export type CalendarSegment = {
  date: IsoDate;
  from: number;
  to: number;
  /** The part where the registration starts / ends (it may cross midnight). */
  first: boolean;
  last: boolean;
};

/** Splits a registration at local midnights, keeping only the dates shown. */
export function segmentsOf(
  start: string,
  end: string,
  dates: readonly IsoDate[],
): CalendarSegment[] {
  const s = localParts(start);
  const e = localParts(end);
  const out: CalendarSegment[] = [];
  const span = diffDays(e.date, s.date);
  for (let i = 0; i <= span; i++) {
    const date = addDays(s.date, i);
    const from = i === 0 ? minuteOfDay(start) : 0;
    const to = i === span ? minuteOfDay(end) : DAY_MINUTES;
    if (to <= from || !dates.includes(date)) continue;
    out.push({ date, from, to, first: i === 0, last: i === span });
  }
  return out;
}

export type CalendarEntry = {
  start: string;
  end: string;
  breaks: DbBreak[];
  postings: PostingAllocation[];
};

const ms = (iso: string) => new Date(iso).getTime();

/**
 * The registration after it is moved or resized in the calendar. A move keeps
 * breaks and posting spans at the same place in the registration. A resize
 * keeps the breaks that are still inside and cuts the posting spans to the
 * new times (a span that falls outside is removed).
 */
export function changeEntry(
  entry: CalendarEntry,
  next: { start: string; end: string },
): CalendarEntry {
  const moved = ms(next.end) - ms(next.start) === ms(entry.end) - ms(entry.start);
  if (moved) {
    const days = diffDays(localParts(next.start).date, localParts(entry.start).date);
    const minutes = minuteOfDay(next.start) - minuteOfDay(entry.start);
    const shift = (iso: string | null) => (iso ? shiftWall(iso, days, minutes) : null);
    return {
      ...next,
      breaks: entry.breaks.map((b) => ({ ...b, start_at: shift(b.start_at) })),
      postings: entry.postings.map((p) => ({
        ...p,
        start_at: shift(p.start_at),
        end_at: shift(p.end_at),
      })),
    };
  }
  const from = ms(next.start);
  const to = ms(next.end);
  return {
    ...next,
    breaks: entry.breaks.filter(
      (b) => !b.start_at || (ms(b.start_at) >= from && ms(b.start_at) < to),
    ),
    postings: entry.postings.flatMap((p) => {
      if (!(p.start_at && p.end_at)) return [p];
      const a = Math.max(ms(p.start_at), from);
      const b = Math.min(ms(p.end_at), to);
      if (b - a < 60_000) return [];
      return [{ ...p, start_at: new Date(a).toISOString(), end_at: new Date(b).toISOString() }];
    }),
  };
}

/** Which colour (0–7) a posting gets in the calendar; the same values always get the same one. */
export function postingColor(values: Record<string, string>): number | null {
  const key = Object.keys(values)
    .sort()
    .map((k) => `${k}=${values[k]}`)
    .join("&");
  if (!key) return null;
  let h = 0;
  for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
  return h % 8;
}
