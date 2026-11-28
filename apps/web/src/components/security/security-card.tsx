"use client";
import Link from "next/link";
import { useActionState, useTransition, useState } from "react";
import { Loader2, ShieldCheck } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { HelpTip } from "@/components/help/help";
import { Field, FormMessage, SubmitButton, fieldProps } from "@/components/form";
import { removeMfaAction, setPasswordAction } from "@/lib/actions/security";
import { initialActionState } from "@/lib/actions/state";
import type { PasswordPolicy } from "@/lib/forms/password";
import { da } from "@/lib/i18n/da";

/** Profil: own password and two-step login. */
export function SecurityCard({
  policy,
  mfaOn,
  mfaRequired,
}: {
  policy: PasswordPolicy;
  mfaOn: boolean;
  mfaRequired: boolean;
}) {
  const [state, action] = useActionState(setPasswordAction, initialActionState);
  const [removed, setRemoved] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const p = da.password;
  const m = da.mfa;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          {p.title}
          <HelpTip>{p.help}</HelpTip>
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-6">
        <form action={action} className="grid gap-3" noValidate>
          <FormMessage state={state} />
          <p className="text-sm text-muted-foreground">
            {p.rule(policy.min_length, policy.require_mixed)}
          </p>
          <Field label={p.new} htmlFor="password" error={state.errors?.password}>
            <Input type="password" autoComplete="new-password" {...fieldProps("password", state)} />
          </Field>
          <Field label={p.repeat} htmlFor="repeat" error={state.errors?.repeat}>
            <Input type="password" autoComplete="new-password" {...fieldProps("repeat", state)} />
          </Field>
          <SubmitButton variant="outline">{p.save}</SubmitButton>
        </form>
        <div className="grid gap-3 border-t pt-4">
          <h3 className="flex items-center gap-1 font-semibold">
            {m.title}
            <HelpTip>{m.profileHelp}</HelpTip>
          </h3>
          <p className="flex items-center gap-2 text-sm" data-testid="mfa-status">
            {mfaOn ? <ShieldCheck className="size-4 text-primary" aria-hidden /> : null}
            {removed ?? (mfaOn ? m.profileOn : m.profileOff)}
          </p>
          {mfaOn && !removed ? (
            mfaRequired ? (
              <p className="text-sm text-muted-foreground">{m.requiredCannotRemove}</p>
            ) : (
              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    const r = await removeMfaAction();
                    setRemoved(r.message ?? null);
                  })
                }
              >
                {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
                {m.remove}
              </Button>
            )
          ) : (
            <Button asChild variant="outline">
              <Link href="/totrin?naeste=profil">{m.enable}</Link>
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
