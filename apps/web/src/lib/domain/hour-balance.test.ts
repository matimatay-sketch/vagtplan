import { describe, expect, it } from "vitest";
import { hourBalance } from "./hour-balance";

const account = { pay_codes: ["AFSP", "AFSP50"], absence_type: "afspadsering" };

describe("hourBalance", () => {
  it("adds earned time off and adjustments, and subtracts what was used", () => {
    const r = hourBalance(account, {
      earned: [
        { payCode: "AFSP", minutes: 120 },
        { payCode: "AFSP50", minutes: 90 },
        { payCode: "OVERTID", minutes: 600 },
      ],
      adjustments: [450, -30],
      used: [
        { code: "afspadsering", minutes: 444 },
        { code: "ferie", minutes: 444 },
      ],
    });
    expect(r).toEqual({ earned: 210, adjusted: 420, used: 444, balance: 186 });
  });
  it("uses nothing when the account has no absence type", () => {
    const r = hourBalance(
      { pay_codes: [], absence_type: null },
      {
        earned: [],
        adjustments: [60],
        used: [{ code: "afspadsering", minutes: 30 }],
      },
    );
    expect(r.balance).toBe(60);
  });
  it("can go below zero", () => {
    const r = hourBalance(account, {
      earned: [],
      adjustments: [],
      used: [{ code: "afspadsering", minutes: 30 }],
    });
    expect(r.balance).toBe(-30);
  });
});
