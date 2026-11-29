import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { signOutAction } from "@/lib/actions/auth";
import { MfaEnroll, MfaVerify } from "@/components/security/mfa-forms";
import { Button } from "@/components/ui/button";
import { da } from "@/lib/i18n/da";

export const metadata: Metadata = { title: "Totrinsbekræftelse" };

/** The second step of a login, or setting up the app when a profile requires it. */
export default async function TwoStepPage({ searchParams }: PageProps<"/totrin">) {
  const { naeste } = await searchParams;
  const next = naeste === "profil" ? "profil" : "oversigt";
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims) redirect("/login");
  if (claims.claims.aal === "aal2") redirect(`/${next}`);
  const { data: factors } = await supabase.auth.mfa.listFactors();
  const verified = factors?.totp.find((f) => f.status === "verified");
  const t = da.mfa;
  return (
    <div className="grid gap-6">
      <div>
        <h1 className="text-2xl font-bold">{t.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {verified ? t.leadVerify : t.leadEnroll}
        </p>
      </div>
      {verified ? <MfaVerify factorId={verified.id} next={next} /> : <MfaEnroll next={next} />}
      <form action={signOutAction}>
        <Button type="submit" variant="ghost" size="sm">
          {t.signOut}
        </Button>
      </form>
    </div>
  );
}
