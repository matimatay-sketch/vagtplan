"use client";
import { useState, useTransition } from "react";
import { Coins, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { estimateWageCostAction, type WageCostEstimate } from "@/lib/actions/wage-cost";
import { formatKroner } from "@/lib/domain/numbers";
import { da } from "@/lib/i18n/da";

const dayFormat = new Intl.DateTimeFormat("da-DK", {
  weekday: "long",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** "Anslå lønomkostning": the planned week priced by the pay rules (payroll.view only). */
export function WageCostButton({
  departmentId,
  weekStart,
  dates,
}: {
  departmentId: string;
  weekStart: string;
  dates: string[];
}) {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState<WageCostEstimate | { error: string } | null>(null);
  const [pending, start] = useTransition();
  const t = da.wageCost;
  return (
    <>
      <Button
        type="button"
        variant="outline"
        disabled={pending}
        onClick={() =>
          start(async () => {
            setResult(await estimateWageCostAction(departmentId, weekStart));
            setOpen(true);
          })
        }
      >
        {pending ? <Loader2 className="animate-spin" aria-hidden /> : <Coins aria-hidden />}
        {t.button}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t.title}</DialogTitle>
            <DialogDescription>{t.lead}</DialogDescription>
          </DialogHeader>
          {result && "error" in result ? (
            <p role="alert" className="text-sm text-destructive">
              {result.error}
            </p>
          ) : result ? (
            <div className="grid gap-4">
              <p
                className="font-display text-3xl font-semibold tabular"
                data-testid="wage-cost-total"
              >
                {formatKroner(result.totalOre)}
              </p>
              <table className="w-full text-sm">
                <tbody>
                  {dates.map((d) => (
                    <tr key={d} className="border-b last:border-0">
                      <th scope="row" className="py-1.5 text-left font-normal capitalize">
                        {dayFormat.format(new Date(`${d}T00:00:00Z`))}
                      </th>
                      <td className="py-1.5 text-right tabular">
                        {formatKroner(result.byDay[d] ?? 0)}
                      </td>
                    </tr>
                  ))}
                  {result.withoutDayOre ? (
                    <tr>
                      <th scope="row" className="py-1.5 text-left font-normal">
                        {t.withoutDay}
                      </th>
                      <td className="py-1.5 text-right tabular">
                        {formatKroner(result.withoutDayOre)}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
              <p className="text-sm text-muted-foreground">{t.counted(result.employees)}</p>
              {result.missing ? (
                <p className="text-sm text-warning-foreground">{t.missing(result.missing)}</p>
              ) : null}
            </div>
          ) : null}
        </DialogContent>
      </Dialog>
    </>
  );
}
