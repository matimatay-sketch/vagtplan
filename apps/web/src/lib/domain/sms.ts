import { da } from "@/lib/i18n/da";
import type { PushMessage } from "./push-notification";

/**
 * A phone number as the SMS provider wants it: digits with the country code,
 * no "+". Eight digits are a Danish number. Anything else is refused.
 */
export function toMsisdn(phone: string): string | null {
  let digits = phone.trim().replace(/[\s().-]/g, "");
  if (!/^\+?\d+$/.test(digits)) return null;
  if (digits.startsWith("+")) digits = digits.slice(1);
  else if (digits.startsWith("00")) digits = digits.slice(2);
  else if (digits.length === 8) digits = `45${digits}`;
  return digits.length >= 10 && digits.length <= 15 ? digits : null;
}

/** Two SMS of 153 characters at most (the link always fits). */
const MAX = 306;

/** The SMS for a notification: its title, short text and a link. Never the message text itself. */
export function smsFromPush(n: PushMessage, siteUrl: string): string {
  const link = `${siteUrl.replace(/\/$/, "")}${n.url}`;
  const text = `${n.title}: ${n.body}`;
  const room = MAX - link.length - 1;
  const cut = text.length > room ? `${text.slice(0, room - 1).trimEnd()}…` : text;
  return `${cut} ${link}`;
}

/** The login SMS: the company and a one-time link. */
export function smsLogin(organization: string, link: string): string {
  return da.sms.login(organization, link);
}
