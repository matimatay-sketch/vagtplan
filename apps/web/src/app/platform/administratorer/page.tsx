import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { AddPlatformAdminForm, RemovePlatformAdmin } from "@/components/platform/platform-admins";
import { requirePlatformAdmin } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { localParts } from "@/lib/domain/schedule-time";
import { da } from "@/lib/i18n/da";

export const metadata: Metadata = { title: "Platformsadministratorer" };

export default async function PlatformAdminsPage() {
  await requirePlatformAdmin();
  const supabase = await createClient();
  const { data: admins, error } = await supabase.rpc("platform_admins");
  if (error) throw new Error(error.message);
  const t = da.platformAdmins;
  return (
    <>
      <PageHeader title={t.title} help={t.help} />
      <Card className="mb-6">
        <CardHeader>
          <CardTitle className="text-base">{t.add}</CardTitle>
        </CardHeader>
        <CardContent>
          <AddPlatformAdminForm />
        </CardContent>
      </Card>
      <Card>
        <CardContent>
          <ul className="grid divide-y" data-testid="platform-admins">
            {(admins ?? []).map((a) => (
              <li
                key={a.user_id}
                className="flex flex-wrap items-center gap-3 py-3"
                data-email={a.email}
              >
                <div className="grid min-w-0 flex-1 gap-0.5">
                  <span className="flex items-center gap-2 font-medium break-all">
                    {a.email}
                    {a.is_me ? <Badge variant="secondary">{t.you}</Badge> : null}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {t.since} {formatDate(localParts(a.created_at).date)}
                    {a.added_by_email ? ` · ${t.addedBy(a.added_by_email)}` : ""}
                  </span>
                </div>
                {a.is_me ? null : <RemovePlatformAdmin userId={a.user_id} email={a.email} />}
              </li>
            ))}
          </ul>
        </CardContent>
      </Card>
    </>
  );
}
