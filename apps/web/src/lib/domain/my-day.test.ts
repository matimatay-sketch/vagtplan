import { describe, expect, it } from "vitest";
import { shiftsOn, weekStrip } from "./my-day";

describe("weekStrip", () => {
  it("is Monday to Sunday of the week holding the day, with dots for shifts", () => {
    // Thursday 17 December 2026.
    const days = weekStrip("2026-12-17", ["2026-12-14T07:00:00Z", "2026-12-17T15:00:00Z"]);
    expect(days.map((d) => d.date)).toEqual([
      "2026-12-14",
      "2026-12-15",
      "2026-12-16",
      "2026-12-17",
      "2026-12-18",
      "2026-12-19",
      "2026-12-20",
    ]);
    expect(days.map((d) => d.shifts)).toEqual([1, 0, 0, 1, 0, 0, 0]);
    expect(days.find((d) => d.isToday)?.date).toBe("2026-12-17");
    expect(days[0]).toMatchObject({ weekday: 1, day: 14 });
  });

  it("counts a shift by its Copenhagen date (23:30 UTC is the next day)", () => {
    const days = weekStrip("2026-12-14", ["2026-12-14T23:30:00Z"]);
    expect(days[0]!.shifts).toBe(0);
    expect(days[1]!.shifts).toBe(1);
  });

  it("works on a Sunday and across the summer-time change", () => {
    // Sunday 29 March 2026 is the change to summer time; 22:30 UTC is 00:30 Monday.
    const days = weekStrip("2026-03-29", ["2026-03-29T22:30:00Z"]);
    expect(days[0]!.date).toBe("2026-03-23");
    expect(days[6]).toMatchObject({ date: "2026-03-29", isToday: true, shifts: 0 });
  });
});

describe("shiftsOn", () => {
  it("keeps the shifts starting on the Copenhagen date, sorted", () => {
    const shifts = [
      { start_at: "2026-12-17T15:00:00Z" },
      { start_at: "2026-12-17T07:00:00Z" },
      { start_at: "2026-12-17T23:30:00Z" },
    ];
    expect(shiftsOn(shifts, "2026-12-17").map((s) => s.start_at)).toEqual([
      "2026-12-17T07:00:00Z",
      "2026-12-17T15:00:00Z",
    ]);
  });
});
