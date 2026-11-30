import { describe, expect, it } from "vitest";
import { smsFromPush, smsLogin, toMsisdn } from "./sms";

describe("toMsisdn", () => {
  it("reads Danish numbers written in the usual ways", () => {
    expect(toMsisdn("12 34 56 78")).toBe("4512345678");
    expect(toMsisdn("+45 12345678")).toBe("4512345678");
    expect(toMsisdn("0045-12-34-56-78")).toBe("4512345678");
  });
  it("keeps a foreign number with its country code", () => {
    expect(toMsisdn("+46 70 123 45 67")).toBe("46701234567");
  });
  it("refuses what is not a phone number", () => {
    expect(toMsisdn("")).toBeNull();
    expect(toMsisdn("1234")).toBeNull();
    expect(toMsisdn("ring til Mads")).toBeNull();
  });
});

describe("smsFromPush", () => {
  it("is the notification's title and text with a link, never longer than two SMS", () => {
    const s = smsFromPush(
      {
        title: "Ny besked fra Lise",
        body: "Åbn Turnus for at læse den.",
        url: "/beskeder/1",
        tag: "x",
      },
      "https://turnus.example",
    );
    expect(s).toBe(
      "Ny besked fra Lise: Åbn Turnus for at læse den. https://turnus.example/beskeder/1",
    );
    const long = smsFromPush(
      { title: "T", body: "x".repeat(400), url: "/a", tag: "x" },
      "https://turnus.example",
    );
    expect(long.length).toBeLessThanOrEqual(306);
    expect(long.endsWith("https://turnus.example/a")).toBe(true);
  });
});

describe("smsLogin", () => {
  it("holds the company and the login link", () => {
    expect(smsLogin("Demo Købmand", "https://turnus.example/auth/confirm?t=1")).toContain(
      "https://turnus.example/auth/confirm?t=1",
    );
    expect(smsLogin("Demo Købmand", "https://x")).toContain("Demo Købmand");
  });
});
