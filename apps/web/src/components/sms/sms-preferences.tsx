"use client";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { setSmsPreferencesAction } from "@/lib/actions/sms";
import { da } from "@/lib/i18n/da";

/** Profil: SMS about changed shifts and new messages (each can be turned off). */
export function SmsPreferences({
  schedule,
  messages,
  hasPhone,
}: {
  schedule: boolean;
  messages: boolean;
  hasPhone: boolean;
}) {
  const [value, setValue] = useState({ schedule, messages });
  const [busy, start] = useTransition();
  const t = da.sms;
  const change = (next: typeof value) => {
    const before = value;
    setValue(next);
    start(async () => {
      const r = await setSmsPreferencesAction(next.schedule, next.messages);
      if (!r.ok) {
        setValue(before);
        toast.error(r.message);
      }
    });
  };
  return (
    <div className="grid gap-2" data-testid="sms-preferences">
      {hasPhone ? null : <p className="text-sm text-muted-foreground">{t.profileNoPhone}</p>}
      <label className="flex min-h-8 items-center gap-2 text-sm pointer-coarse:min-h-11">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={value.schedule}
          disabled={busy}
          onChange={(e) => change({ ...value, schedule: e.target.checked })}
        />
        {t.profileSchedule}
      </label>
      <label className="flex min-h-8 items-center gap-2 text-sm pointer-coarse:min-h-11">
        <input
          type="checkbox"
          className="size-4 accent-primary"
          checked={value.messages}
          disabled={busy}
          onChange={(e) => change({ ...value, messages: e.target.checked })}
        />
        {t.profileMessages}
      </label>
    </div>
  );
}
