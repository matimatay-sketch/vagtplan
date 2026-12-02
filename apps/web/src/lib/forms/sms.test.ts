import { describe, expect, it } from "vitest";
import { smsSettingsSchema } from "./sms";

describe("smsSettingsSchema", () => {
  it("reads the switch, the sender and the kinds", () => {
    expect(
      smsSettingsSchema.parse({ sms_enabled: "on", sms_sender: " Butikken ", kind_schedule: "on" }),
    ).toEqual({ sms_enabled: true, sms_sender: "Butikken", sms_kinds: ["schedule"] });
  });
  it("is off when the box is not ticked", () => {
    expect(smsSettingsSchema.parse({ sms_sender: "Turnus" }).sms_enabled).toBe(false);
  });
  it("refuses a sender the phone networks do not accept", () => {
    expect(smsSettingsSchema.safeParse({ sms_sender: "Alt for langt navn" }).success).toBe(false);
    expect(smsSettingsSchema.safeParse({ sms_sender: "Café" }).success).toBe(false);
    expect(smsSettingsSchema.safeParse({ sms_sender: "" }).success).toBe(false);
  });
});
