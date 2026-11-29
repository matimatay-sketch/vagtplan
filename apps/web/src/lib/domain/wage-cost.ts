import { todayIn } from "./civil-date";

export type CostLine = {
  amountOre: number;
  intervals: { minutes: number; start?: string }[];
};

/**
 * Splits pay lines over the days their time falls on (in the organization's
 * time zone), by minutes. Integer øre: the remainder goes to the largest
 * fractions, so the days add up to the line. Lines without time (fixed
 * amounts) count in the total only.
 */
export function costByDay(lines: CostLine[], timeZone: string) {
  const byDay: Record<string, number> = {};
  let totalOre = 0;
  let withoutDayOre = 0;
  for (const line of lines) {
    totalOre += line.amountOre;
    const timed = line.intervals.filter((i) => i.start && i.minutes > 0);
    const minutes = timed.reduce((a, i) => a + i.minutes, 0);
    if (!minutes) {
      withoutDayOre += line.amountOre;
      continue;
    }
    const exact = timed.map((i) => (line.amountOre * i.minutes) / minutes);
    const parts = exact.map(Math.floor);
    let rest = line.amountOre - parts.reduce((a, b) => a + b, 0);
    const order = exact.map((x, k) => [x - Math.floor(x), k] as const).sort((a, b) => b[0] - a[0]);
    for (const [, k] of order) {
      if (rest <= 0) break;
      parts[k]! += 1;
      rest -= 1;
    }
    timed.forEach((i, k) => {
      const day = todayIn(timeZone, new Date(i.start!));
      byDay[day] = (byDay[day] ?? 0) + parts[k]!;
    });
  }
  return { totalOre, byDay, withoutDayOre };
}
