import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { DescriptionMode } from "@/lib/forms/time-tracking";

type Client = Awaited<ReturnType<typeof createClient>>;

export type TimeTracking = {
  switchEnabled: boolean;
  calendarEnabled: boolean;
  description: DescriptionMode;
};

/** What employees can do when registering time (Opsætning → Tidsregistrering). */
export async function loadTimeTracking(
  supabase: Client,
  organizationId: string,
): Promise<TimeTracking> {
  const { data } = await supabase
    .from("organization_settings")
    .select("time_switch_enabled, time_calendar_enabled, time_description")
    .eq("organization_id", organizationId)
    .maybeSingle();
  return {
    switchEnabled: data?.time_switch_enabled ?? false,
    calendarEnabled: data?.time_calendar_enabled ?? false,
    description: (data?.time_description ?? "off") as DescriptionMode,
  };
}
