import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Logo, NIGHT_DAYPART_COLORS } from "@/components/brand/logo";
import { WallClock, WallRefresh } from "@/components/wall/live";
import { loadWallDisplay } from "@/lib/wall/load";
import { dayBoard, wallName, weekBoard, type WallShift } from "@/lib/domain/wall-board";
import { daypartOf } from "@/lib/domain/daypart";
import { da } from "@/lib/i18n/da";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Vægskærm", robots: { index: false } };

function Shift({
  s,
  timeZone,
  big,
  compact,
}: {
  s: WallShift;
  timeZone: string;
  big?: boolean;
  compact?: boolean;
}) {
  const f = new Intl.DateTimeFormat("da-DK", { hour: "2-digit", minute: "2-digit", timeZone });
  const open = !s.first_name;
  return (
    <li
      className={cn(
        "flex min-w-0 items-center rounded-xl bg-sidebar-accent",
        compact ? "gap-2 py-2 pr-2 pl-2" : "gap-4 py-3 pr-4 pl-3",
        open && "outline-2 outline-dashed outline-offset-[-2px] outline-sidebar-muted",
      )}
      data-testid="wall-shift"
    >
      <span
        aria-hidden
        className="w-2 self-stretch rounded-full"
        style={{ background: NIGHT_DAYPART_COLORS[daypartOf(s.start_at)] }}
      />
      <span className="min-w-0 flex-1">
        <span
          className={cn(
            "block truncate font-semibold text-white",
            big ? "text-3xl" : compact ? "text-base" : "text-xl",
            open && "text-sidebar-muted italic",
          )}
        >
          {wallName(s.first_name, s.last_name)}
        </span>
        {compact ? (
          <span className="block text-sm tabular">
            {f.format(new Date(s.start_at))}–{f.format(new Date(s.end_at))}
          </span>
        ) : null}
        {s.label ? (
          <span className="block truncate text-sm text-sidebar-muted">{s.label}</span>
        ) : null}
      </span>
      {compact ? null : (
        <span className={cn("tabular text-sidebar-foreground", big ? "text-2xl" : "text-lg")}>
          {f.format(new Date(s.start_at))}–{f.format(new Date(s.end_at))}
        </span>
      )}
    </li>
  );
}

function Column({
  title,
  children,
  count,
}: {
  title: string;
  children: React.ReactNode;
  count: number;
}) {
  return (
    <section className="grid content-start gap-3" aria-label={title}>
      <h2 className="flex items-baseline gap-3 font-display text-2xl font-semibold text-white">
        {title}
        <span className="text-lg text-sidebar-muted tabular">{count}</span>
      </h2>
      {count ? (
        <ul className="grid gap-2">{children}</ul>
      ) : (
        <p className="text-sidebar-muted">{da.wall.none}</p>
      )}
    </section>
  );
}

/** A department's published shifts on a screen in the staff room (no login; the link is the key). */
export default async function WallDisplayPage({
  params,
  searchParams,
}: PageProps<"/skaerm/[token]">) {
  const { token } = await params;
  const { visning } = await searchParams;
  const week = visning === "uge";
  const data = await loadWallDisplay(token);
  if (!data) notFound();
  const now = new Date();
  const tz = data.timezone;
  const t = da.wall;
  const clock = new Intl.DateTimeFormat("da-DK", {
    hour: "2-digit",
    minute: "2-digit",
    timeZone: tz,
  }).format(now);
  const dateText = new Intl.DateTimeFormat("da-DK", {
    weekday: "long",
    day: "numeric",
    month: "long",
    timeZone: tz,
  }).format(now);
  const day = dayBoard(data.shifts, now, tz);
  return (
    <div className="min-h-dvh bg-sidebar p-6 text-sidebar-foreground sm:p-10">
      <WallRefresh />
      <header className="mb-8 flex flex-wrap items-end justify-between gap-6">
        <div>
          <Logo className="text-white" />
          <h1 className="mt-4 font-display text-4xl font-semibold text-white sm:text-5xl">
            {data.departmentName}
          </h1>
          <p className="mt-1 text-xl first-letter:uppercase">{dateText}</p>
        </div>
        <div className="grid justify-items-end gap-3">
          <WallClock timeZone={tz} initial={clock} />
          <nav className="flex gap-2 text-sm" aria-label={t.title}>
            <Link
              href={`/skaerm/${token}`}
              aria-current={week ? undefined : "page"}
              className="rounded-full px-3 py-1.5 aria-[current=page]:bg-white aria-[current=page]:text-sidebar"
            >
              {t.day}
            </Link>
            <Link
              href={`/skaerm/${token}?visning=uge`}
              aria-current={week ? "page" : undefined}
              className="rounded-full px-3 py-1.5 aria-[current=page]:bg-white aria-[current=page]:text-sidebar"
            >
              {t.week}
            </Link>
          </nav>
        </div>
      </header>
      {week ? (
        <div className="grid gap-4 md:grid-cols-7" data-testid="wall-week">
          {weekBoard(data.shifts, now, tz).map((d) => (
            <section
              key={d.date}
              aria-label={d.date}
              className={cn(
                "grid min-w-0 content-start gap-2 rounded-2xl p-2",
                d.isToday && "bg-white/5 ring-1 ring-white/20",
              )}
            >
              <h2 className="px-1 font-display text-lg font-semibold text-white first-letter:uppercase">
                {new Intl.DateTimeFormat("da-DK", {
                  weekday: "short",
                  day: "numeric",
                  timeZone: "UTC",
                }).format(new Date(`${d.date}T12:00:00Z`))}
              </h2>
              {d.shifts.length ? (
                <ul className="grid gap-2">
                  {d.shifts.map((s) => (
                    <Shift key={s.id} s={s} timeZone={tz} compact />
                  ))}
                </ul>
              ) : (
                <p className="px-1 text-sm text-sidebar-muted">{t.none}</p>
              )}
            </section>
          ))}
        </div>
      ) : (
        <>
          {day.openCount ? (
            <p className="mb-6 inline-block rounded-full bg-white px-4 py-1.5 font-semibold text-sidebar">
              {t.openCount(day.openCount)}
            </p>
          ) : null}
          <div className="grid gap-8 lg:grid-cols-[1.3fr_1fr_0.8fr]">
            <Column title={t.onShift} count={day.now.length}>
              {day.now.map((s) => (
                <Shift key={s.id} s={s} timeZone={tz} big />
              ))}
            </Column>
            <Column title={t.later} count={day.later.length}>
              {day.later.map((s) => (
                <Shift key={s.id} s={s} timeZone={tz} />
              ))}
            </Column>
            <div className="opacity-70">
              <Column title={t.done} count={day.done.length}>
                {day.done.map((s) => (
                  <Shift key={s.id} s={s} timeZone={tz} />
                ))}
              </Column>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
