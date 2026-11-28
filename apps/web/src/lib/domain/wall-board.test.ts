import { describe, expect, it } from "vitest";
import { dayBoard, weekBoard, wallName, type WallShift } from "./wall-board";

const s = (id: string, start: string, end: string, name: string | null = "Mads"): WallShift => ({
  id,
  start_at: start,
  end_at: end,
  first_name: name,
  last_name: name ? "Hansen" : null,
  label: null,
});

describe("wallName", () => {
  it("shows the first name and the first letter of the last name", () => {
    expect(wallName("Mads", "Hansen")).toBe("Mads H.");
    expect(wallName("Ida", "")).toBe("Ida");
  });
  it("calls a shift without an employee open", () => {
    expect(wallName(null, null)).toBe("Ledig vagt");
  });
});

describe("dayBoard", () => {
  // 10:00 in Copenhagen on 1 July 2026 (summer time, UTC+2).
  const now = new Date("2026-07-01T08:00:00Z");
  const shifts = [
    s("later", "2026-07-01T12:00:00Z", "2026-07-01T20:00:00Z"),
    s("now", "2026-07-01T05:00:00Z", "2026-07-01T13:00:00Z"),
    s("done", "2026-06-30T22:30:00Z", "2026-07-01T06:00:00Z"),
    s("tomorrow", "2026-07-01T22:00:00Z", "2026-07-02T06:00:00Z"),
    s("open", "2026-07-01T14:00:00Z", "2026-07-01T18:00:00Z", null),
  ];
  const board = dayBoard(shifts, now, "Europe/Copenhagen");
  it("splits today into now, later and done, by Copenhagen time", () => {
    expect(board.now.map((x) => x.id)).toEqual(["now"]);
    expect(board.later.map((x) => x.id)).toEqual(["later", "open"]);
    // Started 00:30 local on 1 July: today; 00:00 local on 2 July is tomorrow.
    expect(board.done.map((x) => x.id)).toEqual(["done"]);
  });
  it("counts the open shifts", () => {
    expect(board.openCount).toBe(1);
  });
  it("keeps a shift that started yesterday and is still running", () => {
    const night = s("night", "2026-06-30T20:00:00Z", "2026-07-01T09:00:00Z");
    expect(dayBoard([night], now, "Europe/Copenhagen").now.map((x) => x.id)).toEqual(["night"]);
  });
});

describe("weekBoard", () => {
  it("lists Monday to Sunday of the week with each day's shifts in order", () => {
    // Sunday 29 March 2026 is the day summer time starts.
    const now = new Date("2026-03-25T10:00:00Z");
    const shifts = [
      s("sun", "2026-03-29T07:00:00Z", "2026-03-29T15:00:00Z"),
      s("mon-late", "2026-03-23T12:00:00Z", "2026-03-23T20:00:00Z"),
      s("mon", "2026-03-23T06:00:00Z", "2026-03-23T14:00:00Z"),
      s("next", "2026-03-30T06:00:00Z", "2026-03-30T14:00:00Z"),
    ];
    const week = weekBoard(shifts, now, "Europe/Copenhagen");
    expect(week.map((d) => d.date)).toEqual([
      "2026-03-23",
      "2026-03-24",
      "2026-03-25",
      "2026-03-26",
      "2026-03-27",
      "2026-03-28",
      "2026-03-29",
    ]);
    expect(week[0]!.shifts.map((x) => x.id)).toEqual(["mon", "mon-late"]);
    expect(week[6]!.shifts.map((x) => x.id)).toEqual(["sun"]);
    expect(week[2]!.isToday).toBe(true);
  });
});
