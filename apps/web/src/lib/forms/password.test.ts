import { describe, expect, it } from "vitest";
import { passwordSchema } from "./password";
import { da } from "@/lib/i18n/da";

const policy = { min_length: 10, require_mixed: true };
const parse = (password: string, repeat = password, p = policy) =>
  passwordSchema(p).safeParse({ password, repeat });

describe("passwordSchema", () => {
  it("accepts a password at the minimum length with letters and digits", () => {
    expect(parse("abcdefgh12").success).toBe(true);
  });
  it("rejects one character too short", () => {
    const r = parse("abcdefg12");
    expect(r.success).toBe(false);
    expect(r.error?.issues[0]?.message).toBe(da.password.tooShort(10));
  });
  it("needs both letters and digits when the company says so", () => {
    expect(parse("abcdefghijk").error?.issues[0]?.message).toBe(da.password.needMixed);
    expect(parse("12345678901").error?.issues[0]?.message).toBe(da.password.needMixed);
    expect(
      parse("abcdefghijk", "abcdefghijk", { min_length: 10, require_mixed: false }).success,
    ).toBe(true);
  });
  it("counts Danish letters as letters", () => {
    expect(parse("æøåæøåæøå1").success).toBe(true);
  });
  it("needs the two fields to match", () => {
    const r = parse("abcdefgh12", "abcdefgh13");
    expect(r.error?.issues[0]?.message).toBe(da.password.mismatch);
    expect(r.error?.issues[0]?.path).toEqual(["repeat"]);
  });
});
