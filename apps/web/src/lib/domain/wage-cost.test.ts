import { describe, expect, it } from "vitest";
import { costByDay } from "./wage-cost";

const tz = "Europe/Copenhagen";

describe("costByDay", () => {
  it("puts each line's amount on the days its time falls on", () => {
    const r = costByDay(
      [
        {
          amountOre: 30000,
          intervals: [
            { minutes: 120, start: "2026-07-01T20:00:00Z" }, // 22:00 local, 1 July
            { minutes: 60, start: "2026-07-01T22:00:00Z" }, // 00:00 local, 2 July
          ],
        },
      ],
      tz,
    );
    expect(r.byDay).toEqual({ "2026-07-01": 20000, "2026-07-02": 10000 });
    expect(r.totalOre).toBe(30000);
  });
  it("keeps the øre exact when the split does not divide evenly", () => {
    const r = costByDay(
      [
        {
          amountOre: 100,
          intervals: [
            { minutes: 1, start: "2026-07-01T08:00:00Z" },
            { minutes: 1, start: "2026-07-02T08:00:00Z" },
            { minutes: 1, start: "2026-07-03T08:00:00Z" },
          ],
        },
      ],
      tz,
    );
    expect(Object.values(r.byDay).reduce((a, b) => a + b, 0)).toBe(100);
    expect(Object.values(r.byDay).sort()).toEqual([33, 33, 34]);
  });
  it("counts amounts without time (fixed amounts) in the total only", () => {
    const r = costByDay([{ amountOre: 5000, intervals: [] }], tz);
    expect(r).toEqual({ totalOre: 5000, byDay: {}, withoutDayOre: 5000 });
  });
  it("adds up several lines", () => {
    const r = costByDay(
      [
        { amountOre: 1000, intervals: [{ minutes: 60, start: "2026-07-01T08:00:00Z" }] },
        { amountOre: 500, intervals: [{ minutes: 30, start: "2026-07-01T09:00:00Z" }] },
      ],
      tz,
    );
    expect(r.byDay["2026-07-01"]).toBe(1500);
  });
});
