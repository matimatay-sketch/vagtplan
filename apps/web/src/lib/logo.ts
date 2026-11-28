import "server-only";
import type { createClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;

/** Public URLs of the logos of the user's companies, by organization id. */
export async function loadLogos(supabase: Client): Promise<Record<string, string>> {
  const { data } = await supabase.rpc("my_organization_logos");
  return Object.fromEntries(
    (data ?? []).map((l) => [
      l.organization_id,
      supabase.storage.from("logos").getPublicUrl(l.logo_path).data.publicUrl,
    ]),
  );
}
