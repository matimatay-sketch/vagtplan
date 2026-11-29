/** An hour account's rules: which time-off pay codes credit it, and which absence uses it. */
export type HourAccountRules = { pay_codes: string[]; absence_type: string | null };

/** Balance in minutes: earned (pay runs) + adjustments − used (approved absence). */
export function hourBalance(
  account: HourAccountRules,
  input: {
    earned: { payCode: string; minutes: number }[];
    adjustments: number[];
    used: { code: string; minutes: number }[];
  },
) {
  const earned = input.earned
    .filter((e) => account.pay_codes.includes(e.payCode))
    .reduce((a, e) => a + e.minutes, 0);
  const adjusted = input.adjustments.reduce((a, m) => a + m, 0);
  const used = account.absence_type
    ? input.used.filter((u) => u.code === account.absence_type).reduce((a, u) => a + u.minutes, 0)
    : 0;
  return { earned, adjusted, used, balance: earned + adjusted - used };
}
