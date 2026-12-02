"use client";
import { useState, useTransition } from "react";
import { Loader2, MessageSquareText } from "lucide-react";
import { Button } from "@/components/ui/button";
import { sendLoginSmsAction } from "@/lib/actions/sms";
import { da } from "@/lib/i18n/da";

/** "Send login på SMS" on the employee (employees.invite, SMS on, a phone number). */
export function LoginSmsButton({ employeeId }: { employeeId: string }) {
  const [result, setResult] = useState<{ ok?: boolean; message?: string } | null>(null);
  const [pending, start] = useTransition();
  return (
    <div className="grid gap-2">
      <Button
        type="button"
        variant="outline"
        className="justify-self-start"
        disabled={pending}
        onClick={() => start(async () => setResult(await sendLoginSmsAction(employeeId)))}
      >
        {pending ? (
          <Loader2 className="animate-spin" aria-hidden />
        ) : (
          <MessageSquareText aria-hidden />
        )}
        {da.sms.sendLogin}
      </Button>
      {result?.message ? (
        <p
          role={result.ok ? "status" : "alert"}
          className={result.ok ? "text-sm text-success" : "text-sm text-destructive"}
        >
          {result.message}
        </p>
      ) : null}
    </div>
  );
}
