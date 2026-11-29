"use client";
import { useActionState } from "react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { Input } from "@/components/ui/input";
import { saveLogoAction } from "@/lib/actions/logo";
import { initialActionState } from "@/lib/actions/state";
import { da } from "@/lib/i18n/da";

const t = da.logo;

export function LogoForm({ url }: { url: string | null }) {
  const [state, action] = useActionState(saveLogoAction, initialActionState);
  return (
    <div className="grid gap-4" data-testid="logo-settings">
      {url ? (
        // eslint-disable-next-line @next/next/no-img-element -- a customer's own upload
        <img src={url} alt={t.alt} className="h-12 w-auto max-w-56 rounded bg-sidebar p-2" />
      ) : (
        <p className="text-sm text-muted-foreground">{t.none}</p>
      )}
      <form action={action} className="flex flex-wrap items-end gap-3" noValidate>
        <Field label={t.file} htmlFor="logo" error={state.errors?.logo} help={t.help}>
          <Input
            id="logo"
            name="logo"
            type="file"
            accept="image/png,image/jpeg,image/webp,image/svg+xml"
          />
        </Field>
        <SubmitButton variant="outline">{t.upload}</SubmitButton>
      </form>
      {url ? (
        <form action={action}>
          <input type="hidden" name="remove" value="true" />
          <SubmitButton variant="ghost" size="sm">
            {t.remove}
          </SubmitButton>
        </form>
      ) : null}
      <FormMessage state={state} />
    </div>
  );
}
