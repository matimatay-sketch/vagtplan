import { describe, expect, it, vi } from "vitest";
import { parseAgreementDocument } from "./agreement/schema";
import * as resolve from "./agreement/resolve";
import { EngineContext } from "./context";
import { makeInput } from "../test/support";
import { addDays } from "./time/local-time";

vi.mock("./agreement/resolve", async (original) => {
  const real = await original<typeof import("./agreement/resolve")>();
  return { ...real, resolveAgreement: vi.fn(real.resolveAgreement) };
});

const version = (v: number, from: string, to: string | null, afterMinutes: number) =>
  parseAgreementDocument({
    id: "ctx-test",
    name: "Ctx",
    kind: "agreement",
    version: v,
    valid_from: from,
    valid_to: to,
    inherits_from: "test-base",
    source: "x",
    rules: [{ id: "pause", params: { after_minutes: afterMinutes } }],
  });

describe("EngineContext rule lookup", () => {
  const input = makeInput({
    agreementId: "ctx-test",
    extraDocs: [version(1, "2020-01-01", "2026-06-30", 300), version(2, "2026-07-01", null, 240)],
  });

  it("resolves the agreement once per version, not once per day", () => {
    const spy = vi.mocked(resolve.resolveAgreement);
    spy.mockClear();
    const ctx = new EngineContext(input);
    for (let d = "2026-05-01"; d <= "2026-09-30"; d = addDays(d, 1)) ctx.rule(d, "break");
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it("still uses the version in force on each date", () => {
    const ctx = new EngineContext(input);
    expect(ctx.rule("2026-06-30", "break")?.params.after_minutes).toBe(300);
    expect(ctx.rule("2026-07-01", "break")?.params.after_minutes).toBe(240);
    expect(ctx.day("2026-07-01")?.resolved.date).toBe("2026-07-01");
  });

  it("resolves again for another contract", () => {
    const spy = vi.mocked(resolve.resolveAgreement);
    const two = makeInput({
      extraDocs: [version(1, "2020-01-01", null, 300)],
      contracts: [
        { ...input.contracts[0]!, id: "a", agreementId: "ctx-test", validTo: "2026-05-31" },
        { ...input.contracts[0]!, id: "b", agreementId: "ctx-test", validFrom: "2026-06-01" },
      ],
    });
    spy.mockClear();
    const ctx = new EngineContext(two);
    for (let d = "2026-05-01"; d <= "2026-06-30"; d = addDays(d, 1)) ctx.rule(d, "break");
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
