import { describe, expect, it } from "vitest";
import { descriptionProblem, timeTrackingSchema } from "./time-tracking";

describe("timeTrackingSchema", () => {
  it("reads the switches and the description mode", () => {
    expect(
      timeTrackingSchema.parse({
        time_switch_enabled: "on",
        time_calendar_enabled: "on",
        time_reason_required: "on",
        time_description: "required",
      }),
    ).toEqual({
      time_switch_enabled: true,
      time_calendar_enabled: true,
      time_reason_required: true,
      time_description: "required",
    });
  });
  it("is off when nothing is chosen", () => {
    expect(timeTrackingSchema.parse({})).toEqual({
      time_switch_enabled: false,
      time_calendar_enabled: false,
      time_reason_required: false,
      time_description: "off",
    });
  });
  it("refuses an unknown description mode", () => {
    expect(timeTrackingSchema.safeParse({ time_description: "maybe" }).success).toBe(false);
  });
});

describe("descriptionProblem", () => {
  it("asks for a description only when it is required", () => {
    expect(descriptionProblem("required", "")).toBe("required");
    expect(descriptionProblem("required", "   ")).toBe("required");
    expect(descriptionProblem("required", "Opsætning")).toBeNull();
    expect(descriptionProblem("optional", "")).toBeNull();
    expect(descriptionProblem("off", "")).toBeNull();
  });
  it("refuses a description over 500 characters", () => {
    expect(descriptionProblem("optional", "x".repeat(501))).toBe("too_long");
  });
});
