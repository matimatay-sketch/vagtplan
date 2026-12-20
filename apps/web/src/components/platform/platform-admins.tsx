"use client";
import { useActionState, useEffect, useRef } from "react";
import { Trash2, UserPlus } from "lucide-react";
import { Field, FormMessage, SubmitButton } from "@/components/form";
import { Input } from "@/components/ui/input";
import { addPlatformAdminAction, removePlatformAdminAction } from "@/lib/actions/platform";
import { initialActionState } from "@/lib/actions/state";
import { da } from "@/lib/i18n/da";

const t = da.platformAdmins;

/** Adds a platform administrator by e-mail (an unknown address is invited). */
export function AddPlatformAdminForm() {
  const [state, action] = useActionState(addPlatformAdminAction, initialActionState);
  const ref = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (state.ok) ref.current?.reset();
  }, [state]);
  return (
    <form
      ref={ref}
      action={action}
      className="grid gap-3"
      noValidate
      data-testid="add-platform-admin"
    >
      <FormMessage state={state} />
      <div className="flex flex-wrap items-end gap-2">
        <Field
          label={t.email}
          htmlFor="platform_admin_email"
          error={state.errors?.email}
          className="min-w-64 flex-1"
        >
          <Input
            id="platform_admin_email"
            name="email"
            type="email"
            autoComplete="off"
            defaultValue={(state.values?.email as string | undefined) ?? ""}
            aria-invalid={state.errors?.email ? true : undefined}
          />
        </Field>
        <SubmitButton>
          <UserPlus /> {t.add}
        </SubmitButton>
      </div>
    </form>
  );
}

/** Removes a platform administrator after a confirmation (kept in the audit trail). */
export function RemovePlatformAdmin({ userId, email }: { userId: string; email: string }) {
  const [state, action] = useActionState(removePlatformAdminAction, initialActionState);
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(t.removeConfirm(email))) e.preventDefault();
      }}
      className="grid justify-items-end gap-1"
    >
      <input type="hidden" name="user_id" value={userId} />
      <SubmitButton
        variant="outline"
        size="sm"
        className="text-destructive"
        aria-label={`${t.remove}: ${email}`}
      >
        <Trash2 /> {t.remove}
      </SubmitButton>
      {state.ok ? null : <FormMessage state={state} />}
    </form>
  );
}
