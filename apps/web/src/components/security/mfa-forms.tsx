"use client";
import { useActionState, useState, useTransition } from "react";
import { Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { startMfaEnrollAction, verifyMfaAction } from "@/lib/actions/security";
import { initialActionState } from "@/lib/actions/state";
import { da } from "@/lib/i18n/da";

/** A six-digit code from the authenticator app. */
export function MfaVerify({ factorId, next }: { factorId: string; next: string }) {
  const [state, action] = useActionState(verifyMfaAction, initialActionState);
  const t = da.mfa;
  return (
    <form action={action} className="grid gap-4" noValidate>
      <FormMessage state={state} />
      <input type="hidden" name="factor_id" value={factorId} />
      <input type="hidden" name="next" value={next} />
      <Field label={t.code} htmlFor="mfa-code" error={state.errors?.code}>
        <Input
          id="mfa-code"
          name="code"
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="[0-9]*"
          maxLength={7}
          autoFocus
          required
          aria-invalid={state.errors?.code ? true : undefined}
          aria-describedby={state.errors?.code ? "mfa-code-error" : undefined}
        />
      </Field>
      <SubmitButton>{t.verify}</SubmitButton>
    </form>
  );
}

/** Sets up an authenticator app: QR code and key, then the first code. */
export function MfaEnroll({ next }: { next: string }) {
  const [factor, setFactor] = useState<{ factorId: string; qr: string; secret: string } | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const t = da.mfa;
  if (!factor)
    return (
      <div className="grid gap-3">
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        <Button
          type="button"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await startMfaEnrollAction();
              if ("error" in r) setError(r.error);
              else setFactor(r);
            })
          }
        >
          {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
          {t.start}
        </Button>
      </div>
    );
  return (
    <div className="grid gap-4">
      <p className="text-sm">{t.scan}</p>
      {/* The QR code is an SVG data URL from Supabase Auth. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={factor.qr}
        alt={t.qrAlt}
        className="size-48 rounded-lg border bg-white p-2"
        width={192}
        height={192}
      />
      <p className="text-sm">
        {t.secret}:{" "}
        <code className="rounded bg-muted px-1.5 py-0.5 break-all" data-testid="mfa-secret">
          {factor.secret}
        </code>
      </p>
      <MfaVerify factorId={factor.factorId} next={next} />
    </div>
  );
}
