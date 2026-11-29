import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getAppContext } from "@/lib/auth";
import { da } from "@/lib/i18n/da";
import { OrganizationChoice } from "./choice";

export const metadata: Metadata = { title: "Vælg virksomhed" };

/** After login: users in more than one company choose where to work. */
export default async function ChooseOrganizationPage() {
  const ctx = await getAppContext();
  // No company (e.g. the platform administrator): the usual routing decides.
  if (!ctx) redirect("/oversigt");
  if (ctx.organizations.length <= 1) redirect("/oversigt");
  const t = da.chooseOrganization;
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.lead(ctx.email)}</p>
      </div>
      <OrganizationChoice organizations={ctx.organizations} current={ctx.organization.id} />
    </div>
  );
}
