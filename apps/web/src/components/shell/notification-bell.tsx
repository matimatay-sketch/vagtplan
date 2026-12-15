"use client";
import Link from "next/link";
import { useState } from "react";
import { Bell, MessageSquare } from "lucide-react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { markNotificationsReadAction } from "@/lib/actions/notifications";
import { localParts } from "@/lib/domain/schedule-time";
import { formatDate } from "@/lib/format";
import type { BellItem } from "@/lib/shell/load";
import { cn } from "@/lib/utils";
import { da } from "@/lib/i18n/da";

const t = da.bell;

/**
 * The bell: new schedules, absence decisions and requests, and unread
 * messages. Opening it marks the notifications read (messages stay unread
 * until the conversation is opened).
 */
export function NotificationBell({
  items,
  unread,
  messages,
}: {
  items: BellItem[];
  unread: number;
  messages: number;
}) {
  const [open, setOpen] = useState(false);
  // Read locally once opened; the server catches up on the next navigation.
  const [seen, setSeen] = useState(false);
  const fresh = seen ? 0 : unread;
  const count = fresh + messages;
  const onOpenChange = (next: boolean) => {
    setOpen(next);
    if (next && fresh > 0) {
      setSeen(true);
      void markNotificationsReadAction();
    }
  };
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <button
        type="button"
        onClick={() => onOpenChange(true)}
        className="relative grid size-9 place-items-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground pointer-coarse:size-11"
        aria-label={count > 0 ? `${t.label}: ${t.unread(count)}` : t.label}
        data-testid="bell"
      >
        <Bell className="size-5" aria-hidden />
        {count > 0 ? (
          <span
            className="absolute -top-0.5 -right-0.5 min-w-4.5 rounded-full bg-signal px-1 text-center text-[10px] leading-4.5 font-semibold text-signal-foreground tabular"
            data-testid="bell-count"
            aria-hidden
          >
            {count > 99 ? "99+" : count}
          </span>
        ) : null}
      </button>
      <DialogContent className="max-h-[80dvh] overflow-y-auto sm:max-w-md" data-testid="bell-list">
        <DialogHeader>
          <DialogTitle>{t.title}</DialogTitle>
        </DialogHeader>
        <ul className="grid gap-1">
          {messages > 0 ? (
            <li>
              <Link
                href="/beskeder"
                onClick={() => setOpen(false)}
                className="flex min-h-11 items-center gap-3 rounded-lg border-l-4 border-l-signal bg-accent/50 px-3 py-2 text-sm font-medium hover:bg-accent"
              >
                <MessageSquare className="size-4 shrink-0" aria-hidden />
                {t.messages(messages)}
              </Link>
            </li>
          ) : null}
          {items.map((n) => {
            const isNew = n.unread;
            const at = localParts(n.createdAt);
            return (
              <li key={n.id}>
                <Link
                  href={n.url}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "grid min-h-11 gap-0.5 rounded-lg border-l-4 px-3 py-2 text-sm hover:bg-muted",
                    isNew ? "border-l-primary bg-secondary/60" : "border-l-transparent",
                  )}
                  data-unread={isNew || undefined}
                >
                  <span className="flex items-baseline justify-between gap-2">
                    <span className="font-medium">{n.title}</span>
                    <span className="shrink-0 text-xs text-muted-foreground tabular">
                      {isNew ? (
                        <span className="mr-1 font-semibold text-primary">{t.new}</span>
                      ) : null}
                      {formatDate(at.date)} {at.time}
                    </span>
                  </span>
                  <span className="text-muted-foreground">{n.body}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        {items.length === 0 && messages === 0 ? (
          <p className="text-sm text-muted-foreground">{t.empty}</p>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}
