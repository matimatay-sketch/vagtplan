"use client";
import { useState, useTransition } from "react";
import { Check, Copy, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { NativeSelect } from "@/components/ui/native-select";
import { createWallDisplayAction, endWallDisplayAction } from "@/lib/actions/wall";
import { da } from "@/lib/i18n/da";

function CopyLink({ label, url }: { label: string; url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="grid gap-1">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex gap-2">
        <Input readOnly value={url} aria-label={label} onFocus={(e) => e.currentTarget.select()} />
        <Button
          type="button"
          variant="outline"
          size="icon"
          aria-label={`${label}: ${da.wall.copy}`}
          onClick={async () => {
            await navigator.clipboard?.writeText(url);
            setCopied(true);
          }}
        >
          {copied ? <Check aria-hidden /> : <Copy aria-hidden />}
        </Button>
      </div>
    </div>
  );
}

export function CreateWallDisplay({
  departments,
}: {
  departments: { id: string; name: string }[];
}) {
  const [token, setToken] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const t = da.wall;
  const base = typeof window === "undefined" ? "" : window.location.origin;
  return (
    <form
      className="grid gap-4"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        start(async () => {
          const r = await createWallDisplayAction({
            department_id: String(f.get("department_id") ?? ""),
            name: String(f.get("name") ?? ""),
          });
          if ("error" in r) {
            setError(r.error);
            setToken(null);
          } else {
            setError(null);
            setToken(r.token);
          }
        });
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="wall-name">{t.name}</Label>
        <Input id="wall-name" name="name" placeholder={t.namePlaceholder} maxLength={80} />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="wall-department">{t.department}</Label>
        <NativeSelect id="wall-department" name="department_id">
          {departments.map((d) => (
            <option key={d.id} value={d.id}>
              {d.name}
            </option>
          ))}
        </NativeSelect>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <Button type="submit" disabled={pending} className="justify-self-start">
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
        {t.create}
      </Button>
      {token ? (
        <div
          className="grid gap-3 rounded-xl border border-primary/40 bg-primary/5 p-4"
          role="status"
        >
          <p className="text-sm font-medium">{t.created}</p>
          <CopyLink label={t.dayLink} url={`${base}/skaerm/${token}`} />
          <CopyLink label={t.weekLink} url={`${base}/skaerm/${token}?visning=uge`} />
        </div>
      ) : null}
    </form>
  );
}

export function EndWallDisplay({ id }: { id: string }) {
  const [pending, start] = useTransition();
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      className="text-destructive"
      disabled={pending}
      onClick={() => start(async () => void (await endWallDisplayAction(id)))}
    >
      {pending ? <Loader2 className="animate-spin" aria-hidden /> : null}
      {da.wall.end}
    </Button>
  );
}
