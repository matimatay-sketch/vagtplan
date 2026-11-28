import type { Metadata } from "next";
import { EmptyState, PageHeader } from "@/components/page-header";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { NativeSelect } from "@/components/ui/native-select";
import { Button } from "@/components/ui/button";
import { canIn, requireContext } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { da } from "@/lib/i18n/da";
import { AddStaffingNeed, RemoveStaffingNeed } from "./forms";

export const metadata: Metadata = { title: "Bemanding" };

export default async function StaffingPage({ searchParams }: PageProps<"/vagtplan/bemanding">) {
  const ctx = await requireContext(["schedule.manage"]);
  const { afdeling } = await searchParams;
  const supabase = await createClient();
  const t = da.staffing;
  const { data: departments } = await supabase
    .from("department")
    .select("id, name")
    .eq("organization_id", ctx.organization.id)
    .is("archived_at", null)
    .order("name");
  const allowed = (departments ?? []).filter((d) => canIn(ctx, "schedule.manage", d.id));
  const department = allowed.find((d) => d.id === afdeling) ?? allowed[0];
  const { data: needs } = department
    ? await supabase
        .from("staffing_need")
        .select("id, weekday, start_time, end_time, required")
        .eq("department_id", department.id)
        .is("archived_at", null)
        .order("weekday")
        .order("start_time")
    : { data: [] };
  return (
    <>
      <PageHeader title={t.title} help={t.help} />
      {department ? (
        <div className="grid gap-6">
          <form className="flex flex-wrap items-end gap-2">
            <label className="grid gap-1.5 text-sm font-medium">
              {t.department}
              <NativeSelect name="afdeling" defaultValue={department.id}>
                {allowed.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </NativeSelect>
            </label>
            <Button type="submit" variant="outline">
              {da.common.show}
            </Button>
          </form>
          <div className="grid gap-6 lg:grid-cols-[1fr_1.4fr]">
            <Card>
              <CardHeader>
                <CardTitle>{t.add}</CardTitle>
              </CardHeader>
              <CardContent>
                <AddStaffingNeed key={department.id} departmentId={department.id} />
              </CardContent>
            </Card>
            <section aria-label={department.name} className="grid content-start gap-3">
              {needs?.length ? (
                t.weekdays.map((name, i) => {
                  const day = needs.filter((n) => n.weekday === i + 1);
                  return (
                    <div key={name} className="grid gap-1.5 rounded-xl border bg-card p-3">
                      <h2 className="font-semibold">{name}</h2>
                      {day.length ? (
                        <ul className="grid gap-1" data-testid={`staffing-${i + 1}`}>
                          {day.map((n) => (
                            <li key={n.id} className="flex items-center gap-3 text-sm">
                              <span className="tabular">
                                {n.start_time.slice(0, 5)}–{n.end_time.slice(0, 5)}
                                {n.end_time <= n.start_time ? ` (${t.overnight})` : ""}
                              </span>
                              <span className="font-medium tabular">{n.required}</span>
                              <RemoveStaffingNeed id={n.id} />
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-muted-foreground">{t.none}</p>
                      )}
                    </div>
                  );
                })
              ) : (
                <EmptyState>{t.empty}</EmptyState>
              )}
            </section>
          </div>
        </div>
      ) : (
        <EmptyState action={{ href: "/afdelinger", label: da.nav.departments }}>
          {t.empty}
        </EmptyState>
      )}
    </>
  );
}
