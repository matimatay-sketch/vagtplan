import { addDays, isoWeekday, type IsoDate } from "./civil-date";
import { zonedTime } from "./schedule-time";

/** How many must be on duty in a window on a weekday (1 = Monday). Copenhagen time. */
export type StaffingNeed = {
  id: string;
  weekday: number;
  start_time: string;
  /** Not after the start: the window runs past midnight. */
  end_time: string;
  required: number;
};

export type StaffingResult = {
  needId: string;
  from: string;
  to: string;
  required: number;
  /** The fewest on duty at any moment of the window. */
  lowest: number;
  shortBy: number;
};

const hhmm = (t: string) => t.slice(0, 5);

/** For each of the day's needs: the lowest number of shifts covering the window. */
export function staffingFor(
  date: IsoDate,
  needs: StaffingNeed[],
  shifts: { start_at: string; end_at: string }[],
): StaffingResult[] {
  const weekday = isoWeekday(date);
  return needs
    .filter((n) => n.weekday === weekday && n.required > 0)
    .sort((a, b) => a.start_time.localeCompare(b.start_time))
    .map((n) => {
      const from = zonedTime(date, hhmm(n.start_time));
      const overnight = hhmm(n.end_time) <= hhmm(n.start_time);
      const to = zonedTime(overnight ? addDays(date, 1) : date, hhmm(n.end_time));
      const spans = shifts
        .map((s) => [Math.max(Date.parse(s.start_at), from), Math.min(Date.parse(s.end_at), to)])
        .filter(([a, b]) => a! < b!) as [number, number][];
      // Count at every point where the number on duty can change.
      const points = [from, ...spans.flat()].filter((p) => p >= from && p < to);
      let lowest = Infinity;
      for (const p of points) {
        const c = spans.filter(([a, b]) => a <= p && p < b).length;
        if (c < lowest) lowest = c;
      }
      if (!Number.isFinite(lowest)) lowest = 0;
      return {
        needId: n.id,
        from: hhmm(n.start_time),
        to: hhmm(n.end_time),
        required: n.required,
        lowest,
        shortBy: Math.max(0, n.required - lowest),
      };
    });
}
