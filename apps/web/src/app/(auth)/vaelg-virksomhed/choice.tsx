"use client";
import { useTransition } from "react";
import { Building2, ChevronRight, Loader2 } from "lucide-react";
import { switchOrganizationAction } from "@/lib/actions/auth";
import { da } from "@/lib/i18n/da";

export function OrganizationChoice({
  organizations,
  current,
}: {
  organizations: { id: string; name: string }[];
  current: string;
}) {
  const [pending, start] = useTransition();
  return (
    <ul className="grid gap-2" data-testid="organization-choice">
      {organizations.map((o) => (
        <li key={o.id}>
          <button
            type="button"
            disabled={pending}
            onClick={() => start(() => switchOrganizationAction(o.id))}
            className="flex w-full items-center gap-3 rounded-xl border bg-card px-4 py-4 text-left transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
          >
            <span className="grid size-10 place-items-center rounded-lg bg-secondary text-secondary-foreground">
              <Building2 className="size-5" aria-hidden />
            </span>
            <span className="flex-1">
              <span className="block font-medium">{o.name}</span>
              {o.id === current ? (
                <span className="text-xs text-muted-foreground">{da.chooseOrganization.last}</span>
              ) : null}
            </span>
            {pending ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
