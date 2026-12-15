/** Km from addresses ("Beregn km" on Kørsel): pure helpers around the routing provider. */

export const MAX_ROUTE_STOPS = 20;

/** From, the stops and to, trimmed; null without both ends or with too many stops. */
export function routeStops(from: string, to: string, stops: readonly string[]): string[] | null {
  const a = from.trim();
  const b = to.trim();
  const between = stops.map((s) => s.trim()).filter(Boolean);
  if (!a || !b || between.length > MAX_ROUTE_STOPS) return null;
  return [a, ...between, b];
}

/** Metres → the km field's text, rounded to 100 m and at least 0,1 ("42,5"). */
export function kmInput(meters: number): string {
  const tenths = Math.max(1, Math.round(meters / 100));
  const whole = Math.floor(tenths / 10);
  const rest = tenths % 10;
  return rest ? `${whole},${rest}` : String(whole);
}

/** Google Routes API (computeRoutes): a driving route in Denmark through the stops. */
export function googleRoutesBody(addresses: readonly string[]) {
  return {
    origin: { address: addresses[0] },
    destination: { address: addresses[addresses.length - 1] },
    intermediates: addresses.slice(1, -1).map((address) => ({ address })),
    travelMode: "DRIVE",
    regionCode: "dk",
    languageCode: "da",
  };
}

/** The distance of the first route in a computeRoutes answer, or null. */
export function meters(answer: unknown): number | null {
  const routes = (answer as { routes?: { distanceMeters?: unknown }[] } | null)?.routes;
  const m = routes?.[0]?.distanceMeters;
  return typeof m === "number" && Number.isFinite(m) && m > 0 ? m : null;
}
