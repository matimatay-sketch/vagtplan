import "server-only";
import { googleRoutesBody, meters } from "@/lib/domain/route-distance";

/**
 * Driving distance between addresses for "Beregn km" on Kørsel. The provider
 * is set on the server: ROUTING_PROVIDER=google with GOOGLE_MAPS_API_KEY (the
 * Routes API). ROUTING_BASE_URL points e2e at the mock.
 */
export function routingConfigured(): boolean {
  return process.env.ROUTING_PROVIDER === "google" && Boolean(process.env.GOOGLE_MAPS_API_KEY);
}

export type RouteResult =
  { ok: true; meters: number } | { ok: false; reason: "not_found" | "error" };

export async function routeMeters(addresses: string[]): Promise<RouteResult> {
  if (!routingConfigured()) return { ok: false, reason: "error" };
  const base = process.env.ROUTING_BASE_URL ?? "https://routes.googleapis.com";
  try {
    const res = await fetch(`${base}/directions/v2:computeRoutes`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-Goog-Api-Key": process.env.GOOGLE_MAPS_API_KEY!,
        "X-Goog-FieldMask": "routes.distanceMeters",
      },
      body: JSON.stringify(googleRoutesBody(addresses)),
      signal: AbortSignal.timeout(10_000),
      cache: "no-store",
    });
    // 400 is an address Google cannot place; anything else is the service.
    if (res.status === 400 || res.status === 404) return { ok: false, reason: "not_found" };
    if (!res.ok) return { ok: false, reason: "error" };
    const m = meters(await res.json());
    return m === null ? { ok: false, reason: "not_found" } : { ok: true, meters: m };
  } catch {
    return { ok: false, reason: "error" };
  }
}
