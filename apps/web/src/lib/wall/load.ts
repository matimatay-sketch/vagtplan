import "server-only";
import { createServiceClient } from "@/lib/supabase/server";
import { addDays, isoWeekday, todayIn } from "@/lib/domain/civil-date";
import type { WallShift } from "@/lib/domain/wall-board";

/**
 * The department's published shifts around this week, for a wall display
 * token, or null when the link is unknown or stopped. The token is checked in
 * the database before the service client reads anything, and every query is
 * limited to that organization and department. Only names leave the server.
 */
export async function loadWallDisplay(token: string, now = new Date()) {
  if (!/^[0-9a-f]{48}$/.test(token)) return null;
  const db = createServiceClient();
  const { data } = await db.rpc("wall_display_lookup", { p_token: token });
  const w = data?.[0];
  if (!w) return null;
  const today = todayIn(w.timezone, now);
  const monday = addDays(today, 1 - isoWeekday(today));
  // A day either side covers the time zone and night shifts from Sunday.
  const from = `${addDays(monday, -1)}T00:00:00Z`;
  const to = `${addDays(monday, 8)}T00:00:00Z`;
  const { data: shifts } = await db
    .from("shift")
    .select("id, published")
    .eq("organization_id", w.organization_id)
    .eq("department_id", w.department_id)
    .not("published", "is", null)
    .is("archived_at", null)
    .gte("start_at", from)
    .lt("start_at", to)
    .order("start_at")
    .limit(1000);
  const snapshots = (shifts ?? []).flatMap((s) => {
    const p = s.published as Record<string, string | null> | null;
    return p?.start_at && p.end_at ? [{ id: s.id, p }] : [];
  });
  const ids = [...new Set(snapshots.map((s) => s.p.employee_id).filter((x): x is string => !!x))];
  const { data: people } = ids.length
    ? await db
        .from("employee")
        .select("id, first_name, last_name")
        .eq("organization_id", w.organization_id)
        .in("id", ids)
    : { data: [] };
  const byId = new Map((people ?? []).map((e) => [e.id, e]));
  const rows: WallShift[] = snapshots.map(({ id, p }) => {
    const e = p.employee_id ? byId.get(p.employee_id) : undefined;
    return {
      id,
      start_at: p.start_at!,
      end_at: p.end_at!,
      first_name: e?.first_name ?? null,
      last_name: e?.last_name ?? null,
      label: p.label ?? null,
    };
  });
  return { departmentName: w.department_name, timezone: w.timezone, shifts: rows };
}
