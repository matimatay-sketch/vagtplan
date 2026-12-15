import "server-only";
import { createClient } from "@/lib/supabase/server";
import { routingConfigured } from "./distance";

/** "Beregn km" is shown when the organization turned it on and the server has a provider. */
export async function routingEnabled(organizationId: string): Promise<boolean> {
  if (!routingConfigured()) return false;
  const supabase = await createClient();
  const { data } = await supabase
    .from("organization_settings")
    .select("mileage_routing_enabled")
    .eq("organization_id", organizationId)
    .maybeSingle();
  return data?.mileage_routing_enabled ?? false;
}
