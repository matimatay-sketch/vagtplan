import { describe, expect, it } from "vitest";
import { staffingNeedSchema } from "./staffing";

const base = {
  department_id: "30000000-0000-0000-0000-000000000001",
  weekday: "1",
  start_time: "08:00",
  end_time: "16:00",
  required: "2",
};

describe("staffingNeedSchema", () => {
  it("accepts a need", () => {
    expect(staffingNeedSchema.parse(base)).toMatchObject({ weekday: 1, required: 2 });
  });
  it("accepts a window past midnight", () => {
    expect(
      staffingNeedSchema.safeParse({ ...base, start_time: "22:00", end_time: "06:00" }).success,
    ).toBe(true);
  });
  it("rejects the same start and end", () => {
    const r = staffingNeedSchema.safeParse({ ...base, end_time: "08:00" });
    expect(r.error?.issues[0]?.path).toEqual(["end_time"]);
  });
  it("needs at least one person and a weekday 1–7", () => {
    expect(staffingNeedSchema.safeParse({ ...base, required: "0" }).success).toBe(false);
    expect(staffingNeedSchema.safeParse({ ...base, weekday: "8" }).success).toBe(false);
  });
});
