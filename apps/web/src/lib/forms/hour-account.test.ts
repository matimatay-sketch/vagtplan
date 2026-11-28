import { describe, expect, it } from "vitest";
import { hourAccountSchema, hourAdjustmentSchema } from "./hour-account";

describe("hourAccountSchema", () => {
  it("makes a code from the name and splits the pay codes", () => {
    expect(
      hourAccountSchema.parse({
        name: "Afspadsering 50 %",
        pay_codes: "AFSP, AFSP50 ,",
        absence_type: "",
      }),
    ).toEqual({
      name: "Afspadsering 50 %",
      code: "afspadsering",
      pay_codes: ["AFSP", "AFSP50"],
      absence_type: null,
    });
  });
  it("turns Danish letters into a code", () => {
    expect(hourAccountSchema.parse({ name: "Flex-tid Ørsted", pay_codes: "" }).code).toBe(
      "flex_tid_oersted",
    );
  });
});

describe("hourAdjustmentSchema", () => {
  it("reads hours with a decimal comma, also negative", () => {
    expect(
      hourAdjustmentSchema.parse({
        employee_id: "50000000-0000-0000-0000-000000000002",
        account_id: "e0000000-0000-0000-0000-000000000001",
        hours: "-7,5",
        note: "Rettelse",
      }).minutes,
    ).toBe(-450);
  });
  it("needs a reason and more than zero", () => {
    const base = {
      employee_id: "50000000-0000-0000-0000-000000000002",
      account_id: "e0000000-0000-0000-0000-000000000001",
    };
    expect(hourAdjustmentSchema.safeParse({ ...base, hours: "0", note: "x" }).success).toBe(false);
    expect(hourAdjustmentSchema.safeParse({ ...base, hours: "2", note: " " }).success).toBe(false);
  });
});
