import "server-only";
import type { createClient, createServiceClient } from "@/lib/supabase/server";

type Client = Awaited<ReturnType<typeof createClient>>;
type Service = ReturnType<typeof createServiceClient>;

/**
 * Gives an employee without a login a background login (confirmed, no
 * password, an e-mail address that never receives mail) with the company's
 * default profile. Returns the login's e-mail, or null on failure. Callers
 * have checked the user's right on the employee first.
 */
export async function ensurePlaceholderLogin(
  supabase: Client,
  service: Service,
  organizationId: string,
  employeeId: string,
): Promise<string | null> {
  const { data: org } = await supabase
    .from("organization")
    .select("default_profile_id")
    .eq("id", organizationId)
    .single();
  if (!org?.default_profile_id) return null;
  const email = `medarbejder-${employeeId}@login.turnus.invalid`;
  const { data: created, error } = await service.auth.admin.createUser({
    email,
    email_confirm: true,
    app_metadata: { turnus_placeholder: true },
  });
  if (error || !created.user) return null;
  const userId = created.user.id;
  const [{ error: memberError }, { error: linkError }] = await Promise.all([
    service.from("membership").insert({
      organization_id: organizationId,
      user_id: userId,
      profile_id: org.default_profile_id,
    }),
    service
      .from("employee")
      .update({ user_id: userId, login_placeholder: true })
      .eq("id", employeeId),
  ]);
  return memberError || linkError ? null : email;
}
