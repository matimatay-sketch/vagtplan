import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { AppContext } from "@/lib/auth";
import { pushNotification, type PushKind, type PushPayload } from "@/lib/domain/push-notification";

type Client = Awaited<ReturnType<typeof createClient>>;

export type BellItem = {
  id: string;
  title: string;
  body: string;
  url: string;
  createdAt: string;
  unread: boolean;
};

export type ShellOptions = {
  /** Shortcuts on Oversigt and the "+" button (Opsætning). */
  quickActions: boolean;
  /** The bell with the user's latest notifications, or null when it is turned off. */
  bell: { items: BellItem[]; unread: number } | null;
};

/** What the app's frame shows besides the menu: the "+" button and the bell. */
export async function loadShell(supabase: Client, ctx: AppContext): Promise<ShellOptions> {
  const { data: settings } = await supabase
    .from("organization_settings")
    .select("quick_actions_enabled, notification_bell_enabled")
    .eq("organization_id", ctx.organization.id)
    .maybeSingle();
  const quickActions = settings?.quick_actions_enabled ?? true;
  if (!(settings?.notification_bell_enabled ?? true)) return { quickActions, bell: null };
  const [{ data: rows }, { count }] = await Promise.all([
    supabase
      .from("notification")
      .select("id, kind, payload, created_at, read_at")
      .eq("organization_id", ctx.organization.id)
      .eq("user_id", ctx.userId)
      .order("created_at", { ascending: false })
      .limit(20),
    supabase
      .from("notification")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", ctx.organization.id)
      .eq("user_id", ctx.userId)
      .is("read_at", null),
  ]);
  const items = (rows ?? []).map((r) => {
    const n = pushNotification(r.kind as PushKind, (r.payload ?? {}) as PushPayload);
    return {
      id: r.id,
      title: n.title,
      body: n.body,
      url: n.url,
      createdAt: r.created_at,
      unread: r.read_at === null,
    };
  });
  return { quickActions, bell: { items, unread: count ?? 0 } };
}
