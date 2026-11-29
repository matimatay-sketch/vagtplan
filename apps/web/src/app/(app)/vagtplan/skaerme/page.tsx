import type { Metadata } from "next";
import { Monitor } from "lucide-react";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { canIn, requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { formatDate } from "@/lib/format";
import { da } from "@/lib/i18n/da";
import { CreateWallDisplay, EndWallDisplay } from "./forms";

export const metadata: Metadata = { title: "Vægskærme" };

export default async function WallDisplaysPage() {
  const ctx = await requireContext(["schedule.manage"]);
  const supabase = await createClient();
  const t = da.wall;
  const [{ data: screens }, { data: departments }] = await Promise.all([
    supabase
      .from("wall_display")
      .select(
        "id, name, created_at, department:department!wall_display_organization_id_department_id_fkey (name)",
      )
      .eq("organization_id", ctx.organization.id)
      .is("archived_at", null)
      .order("created_at", { ascending: false }),
    supabase
      .from("department")
      .select("id, name")
      .eq("organization_id", ctx.organization.id)
      .is("archived_at", null)
      .order("name"),
  ]);
  const allowed = (departments ?? []).filter((d) => canIn(ctx, "schedule.manage", d.id));
  return (
    <>
      <PageHeader title={t.title} help={t.help} />
      <div className="grid gap-6 lg:grid-cols-[1fr_1.2fr]">
        <Card>
          <CardHeader>
            <CardTitle>{t.create}</CardTitle>
          </CardHeader>
          <CardContent>
            <CreateWallDisplay departments={allowed} />
          </CardContent>
        </Card>
        <section className="grid content-start gap-3" aria-label={t.title}>
          {screens?.length ? (
            <ul className="grid gap-2">
              {screens.map((s) => (
                <li
                  key={s.id}
                  className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-4"
                  data-testid="wall-display-row"
                >
                  <Monitor className="size-5 text-muted-foreground" aria-hidden />
                  <div className="min-w-0 flex-1">
                    <p className="font-medium">{s.name}</p>
                    <p className="text-sm text-muted-foreground">
                      {s.department?.name} · {t.since(formatDate(s.created_at.slice(0, 10)))}
                    </p>
                  </div>
                  <EndWallDisplay id={s.id} />
                </li>
              ))}
            </ul>
          ) : (
            <EmptyState>
              {t.empty} {t.emptyAction}
            </EmptyState>
          )}
        </section>
      </div>
    </>
  );
}
