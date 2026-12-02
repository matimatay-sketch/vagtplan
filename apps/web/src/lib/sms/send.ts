import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import { pushNotification, type PushKind } from "@/lib/domain/push-notification";
import { smsFromPush, toMsisdn } from "@/lib/domain/sms";
import { env } from "@/lib/env";

/**
 * SMS through a provider chosen on the server (SMS_PROVIDER):
 *   gatewayapi  GatewayAPI's REST API (EU), token in GATEWAYAPI_TOKEN;
 *   webhook     a JSON POST to SMS_WEBHOOK_URL (tests and own gateways).
 * Without a provider nothing is sent, and the SMS wait in the outbox.
 * Another provider is a new case here, not new callers.
 */
export function smsConfigured(): boolean {
  const p = process.env.SMS_PROVIDER;
  if (p === "gatewayapi") return !!process.env.GATEWAYAPI_TOKEN;
  if (p === "webhook") return !!process.env.SMS_WEBHOOK_URL;
  return false;
}

/** Sends one SMS. True when the provider accepted it. */
export async function sendSms(msisdn: string, sender: string, text: string): Promise<boolean> {
  const p = process.env.SMS_PROVIDER;
  const init = { method: "POST", redirect: "error" as const, signal: AbortSignal.timeout(10_000) };
  if (p === "gatewayapi") {
    const res = await fetch(process.env.GATEWAYAPI_URL ?? "https://gatewayapi.eu/rest/mtsms", {
      ...init,
      headers: {
        "content-type": "application/json",
        authorization: `Token ${process.env.GATEWAYAPI_TOKEN}`,
      },
      body: JSON.stringify({ sender, message: text, recipients: [{ msisdn: Number(msisdn) }] }),
    });
    return res.ok;
  }
  if (p === "webhook") {
    const res = await fetch(process.env.SMS_WEBHOOK_URL!, {
      ...init,
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ to: msisdn, sender, text }),
    });
    return res.ok;
  }
  return false;
}

/** Sends due SMS from the outbox (claimed in the database, so never twice). */
export async function dispatchSms(limit = 50): Promise<number> {
  if (!smsConfigured()) return 0;
  const db = createServiceClient();
  const { data, error } = await db.rpc("sms_claim", { p_limit: limit });
  if (error || !data?.length) return 0;
  await Promise.all(
    data.map(async (row) => {
      const to = row.phone ? toMsisdn(row.phone) : null;
      if (!to) {
        await db.rpc("sms_result", {
          p_id: row.id,
          p_ok: false,
          p_error: "no valid number",
          p_give_up: true,
        });
        return;
      }
      const text = smsFromPush(
        pushNotification(row.kind as PushKind, row.payload as Record<string, unknown>),
        env.siteUrl,
      );
      let ok = false;
      try {
        ok = await sendSms(to, row.sender ?? "Turnus", text);
      } catch {
        ok = false;
      }
      await db.rpc("sms_result", { p_id: row.id, p_ok: ok, p_error: ok ? "" : "provider refused" });
    }),
  );
  return data.length;
}
