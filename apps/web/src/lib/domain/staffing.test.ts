import { describe, expect, it } from "vitest";
import { staffingFor, type StaffingNeed } from "./staffing";

const need = (weekday: number, start: string, end: string, required: number): StaffingNeed => ({
  id: `${weekday}-${start}`,
  weekday,
  start_time: start,
  end_time: end,
  required,
});
const shift = (start: string, end: string) => ({ start_at: start, end_at: end });

describe("staffingFor", () => {
  // Wednesday 1 July 2026 (summer time, UTC+2).
  const date = "2026-07-01";
  it("counts the fewest on duty at any moment in the window", () => {
    const r = staffingFor(
      date,
      [need(3, "08:00", "16:00", 2)],
      [
        shift("2026-07-01T06:00:00Z", "2026-07-01T14:00:00Z"), // 08–16 local
        shift("2026-07-01T06:00:00Z", "2026-07-01T10:00:00Z"), // 08–12
        shift("2026-07-01T11:00:00Z", "2026-07-01T14:00:00Z"), // 13–16
      ],
    );
    // 12–13 only one person.
    expect(r).toEqual([
      expect.objectContaining({ required: 2, lowest: 1, shortBy: 1, from: "08:00", to: "16:00" }),
    ]);
  });
  it("is fully staffed exactly at the boundaries", () => {
    const r = staffingFor(
      date,
      [need(3, "08:00", "16:00", 1)],
      [
        shift("2026-07-01T06:00:00Z", "2026-07-01T10:00:00Z"),
        shift("2026-07-01T10:00:00Z", "2026-07-01T14:00:00Z"),
      ],
    );
    expect(r[0]!.shortBy).toBe(0);
  });
  it("ignores needs for other weekdays", () => {
    expect(staffingFor(date, [need(4, "08:00", "16:00", 1)], [])).toEqual([]);
  });
  it("handles a window past midnight", () => {
    const r = staffingFor(
      date,
      [need(3, "22:00", "06:00", 1)],
      [
        shift("2026-07-01T20:00:00Z", "2026-07-02T04:00:00Z"), // 22–06 local
      ],
    );
    expect(r[0]!.shortBy).toBe(0);
  });
  it("counts nobody when there are no shifts", () => {
    const r = staffingFor(date, [need(3, "08:00", "12:00", 3)], []);
    expect(r[0]).toMatchObject({ lowest: 0, shortBy: 3 });
  });
  it("uses Copenhagen time on the day summer time starts", () => {
    // Sunday 29 March 2026: 02:00 → 03:00. 01:00–05:00 local is 00:00–03:00 UTC.
    const r = staffingFor(
      "2026-03-29",
      [need(7, "01:00", "05:00", 1)],
      [shift("2026-03-29T00:00:00Z", "2026-03-29T03:00:00Z")],
    );
    expect(r[0]!.shortBy).toBe(0);
  });
});
