"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Lock, Plus } from "lucide-react";
import { formatMinutes } from "@vagtplan/rules-engine";
import { Button } from "@/components/ui/button";
import { Alert } from "@/components/ui/alert";
import {
  EntryDialog,
  type EntryDraft,
  type EntrySupplements,
} from "@/components/time/entry-dialog";
import { moveTimeEntryAction } from "@/lib/actions/time";
import { trackSaving } from "@/lib/schedule/saving";
import { daypartOf } from "@/lib/domain/daypart";
import { localParts, timeRange } from "@/lib/domain/schedule-time";
import { unpaidMinutes } from "@/lib/domain/breaks";
import { currentPosting, postingText, type PostingDimension } from "@/lib/domain/posting";
import {
  DAY_MINUTES,
  SNAP_MINUTES,
  atMinute,
  changeEntry,
  minuteOfDay,
  postingColor,
  segmentsOf,
  shiftWall,
  snap,
} from "@/lib/domain/time-calendar";
import type { IsoDate } from "@/lib/domain/civil-date";
import type { TimeRow } from "@/lib/time/load";
import type { DeviationContext } from "@/lib/time/deviation-types";
import type { DescriptionMode } from "@/lib/forms/time-tracking";
import { cn } from "@/lib/utils";
import { da } from "@/lib/i18n/da";

/** Pixels per hour on the grid. */
const HOUR_PX = 48;
const PX = HOUR_PX / 60;
/** The grid opens scrolled to this hour. */
const FIRST_HOUR = 6;

/** Decorative project colours (the project's name is always written as text too). */
const HUES = [168, 28, 212, 340, 96, 262, 48, 190];
const stripe = (c: number | null) => (c === null ? "var(--dp)" : `hsl(${HUES[c]} 55% 46%)`);

/** Pauses live refreshes while a block is drawn or dragged (see RealtimeRefresh). */
function setBusy(busy: boolean) {
  if (busy) document.body.dataset.scheduleBusy = "1";
  else delete document.body.dataset.scheduleBusy;
}

type Drag = {
  kind: "move" | "start" | "end";
  row: TimeRow;
  start: string;
  end: string;
  x: number;
  y: number;
  colWidth: number;
  moved: boolean;
};

type Draw = { date: IsoDate; anchor: number; current: number };

export function TimeCalendar({
  rows,
  dates,
  today,
  phone,
  daily,
  employeeId,
  posting,
  supplements,
  deviation,
  descriptionMode,
}: {
  rows: TimeRow[];
  /** The week (Monday–Sunday). */
  dates: IsoDate[];
  today: IsoDate;
  /** Phones show one day at a time. */
  phone: boolean;
  /** Local date → working minutes (the legal daily total). */
  daily: Record<IsoDate, number>;
  employeeId: string;
  posting: PostingDimension[];
  supplements: EntrySupplements;
  deviation: DeviationContext;
  descriptionMode: DescriptionMode;
}) {
  const t = da.timeCalendar;
  const router = useRouter();
  const [day, setDay] = useState<IsoDate>(dates.includes(today) ? today : dates[0]!);
  const shown = phone ? [day] : dates;
  const [draft, setDraft] = useState<EntryDraft | null>(null);
  const close = useCallback(() => setDraft(null), []);
  const [notice, setNotice] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [draw, setDraw] = useState<Draw | null>(null);
  // Optimistic times after a move, until the page has the stored ones.
  const [moved, setMoved] = useState<{
    rows: TimeRow[];
    times: Record<string, { start: string; end: string }>;
  }>({ rows, times: {} });
  if (moved.rows !== rows) setMoved({ rows, times: {} });
  const scroller = useRef<HTMLDivElement>(null);
  const now = useNow();

  useEffect(() => {
    scroller.current?.scrollTo({ top: FIRST_HOUR * HOUR_PX - 12 });
  }, []);

  const minuteAt = (el: HTMLElement, clientY: number) =>
    Math.max(0, Math.min(DAY_MINUTES, (clientY - el.getBoundingClientRect().top) / PX));

  /** Drawing a new block on an empty part of a day. Touch only taps (it scrolls otherwise). */
  function startDraw(e: React.PointerEvent<HTMLDivElement>, date: IsoDate) {
    if (e.button !== 0 || e.target !== e.currentTarget) return;
    const col = e.currentTarget;
    const anchor = Math.floor(minuteAt(col, e.clientY) / SNAP_MINUTES) * SNAP_MINUTES;
    if (e.pointerType === "touch") {
      const up = () => {
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
        openNew(date, anchor, anchor + 60);
      };
      const cancel = () => {
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
      };
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
      return;
    }
    e.preventDefault();
    let current = anchor;
    setDraw({ date, anchor, current });
    setBusy(true);
    const move = (ev: PointerEvent) => {
      current = snap(minuteAt(col, ev.clientY));
      setDraw({ date, anchor, current });
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setBusy(false);
      setDraw(null);
      const from = Math.min(anchor, current);
      const to = Math.max(anchor, current);
      // A click (or a very short drag) gives an hour.
      openNew(date, from, to - from < SNAP_MINUTES ? Math.min(from + 60, DAY_MINUTES) : to);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function openNew(date: IsoDate, from: number, to: number) {
    setNotice(null);
    setDraft({
      mode: "create",
      employeeId,
      departmentId: null,
      date,
      times: { start: atMinute(date, from), end: atMinute(date, to) },
    });
  }

  /** Moving a block, or resizing it from an edge. A plain click opens it. */
  function startDrag(e: React.PointerEvent<HTMLElement>, row: TimeRow, kind: Drag["kind"]) {
    if (e.button !== 0 || e.pointerType === "touch" || !draggable(row)) return;
    e.preventDefault();
    e.stopPropagation();
    const col = (e.currentTarget as HTMLElement).closest<HTMLElement>("[data-day]");
    const times = moved.times[row.entryId!] ?? { start: row.start, end: row.end! };
    const base: Drag = {
      kind,
      row,
      start: times.start,
      end: times.end,
      x: e.clientX,
      y: e.clientY,
      colWidth: col?.getBoundingClientRect().width || 1,
      moved: false,
    };
    let current = base;
    setDrag(base);
    setBusy(true);
    const startIdx = shown.indexOf(localParts(times.start).date);
    const move = (ev: PointerEvent) => {
      const dy = ev.clientY - base.y;
      const dx = ev.clientX - base.x;
      const minutes = snap(dy / PX);
      let next = { start: base.start, end: base.end };
      if (kind === "move") {
        const days =
          startIdx < 0
            ? 0
            : Math.max(
                -startIdx,
                Math.min(shown.length - 1 - startIdx, Math.round(dx / base.colWidth)),
              );
        next = {
          start: shiftWall(base.start, days, minutes),
          end: shiftWall(base.end, days, minutes),
        };
      } else if (kind === "start") {
        const start = shiftWall(base.start, 0, minutes);
        if (new Date(base.end).getTime() - new Date(start).getTime() >= SNAP_MINUTES * 60_000)
          next = { start, end: base.end };
      } else {
        const end = shiftWall(base.end, 0, minutes);
        if (new Date(end).getTime() - new Date(base.start).getTime() >= SNAP_MINUTES * 60_000)
          next = { start: base.start, end };
      }
      current = { ...base, ...next, moved: base.moved || Math.abs(dy) > 3 || Math.abs(dx) > 3 };
      setDrag(current);
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setBusy(false);
      setDrag(null);
      if (!current.moved || (current.start === base.start && current.end === base.end)) {
        if (!current.moved) open(row);
        return;
      }
      void save(row, { start: current.start, end: current.end });
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  async function save(row: TimeRow, next: { start: string; end: string }) {
    const id = row.entryId!;
    setNotice(null);
    setMoved((m) => ({ ...m, times: { ...m.times, [id]: next } }));
    const result = await trackSaving(moveTimeEntryAction({ id, ...next }));
    if (result.ok) {
      router.refresh();
      return;
    }
    setMoved((m) => {
      const { [id]: _, ...times } = m.times;
      return { ...m, times };
    });
    if (result.needsDialog) {
      // A deviation reason is needed now: open the registration with the new times.
      const c = changeEntry(
        { start: row.start, end: row.end!, breaks: row.breaks, postings: row.postingAllocations },
        next,
      );
      setDraft({
        mode: "edit",
        row: {
          ...row,
          date: localParts(c.start).date,
          start: c.start,
          end: c.end,
          breaks: c.breaks,
          postingAllocations: c.postings,
        },
      });
    } else if (result.message) setNotice(result.message);
  }

  function open(row: TimeRow) {
    setNotice(null);
    if (row.kind === "missing" && row.shiftId)
      setDraft({
        mode: "create",
        employeeId,
        departmentId: row.departmentId,
        date: row.date,
        plan: { shiftId: row.shiftId, start: row.start, end: row.end!, breaks: row.breaks },
      });
    else if (row.status === "pending") setDraft({ mode: "edit", row });
  }

  const blocks = rows.flatMap((row) => {
    const live = drag?.row === row ? { start: drag.start, end: drag.end } : null;
    const times = live ??
      (row.entryId ? moved.times[row.entryId] : undefined) ?? {
        start: row.start,
        end: row.end ?? now ?? row.start,
      };
    if (!row.end && row.kind === "missing") return [];
    return segmentsOf(times.start, times.end, shown).map((seg) => ({
      row,
      seg,
      times,
      live: !!live,
    }));
  });

  return (
    <div className="grid gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          onClick={() =>
            openNew(phone ? day : dates.includes(today) ? today : dates[0]!, 8 * 60, 16 * 60)
          }
          data-testid="calendar-new"
        >
          <Plus /> {t.newEntry}
        </Button>
        {notice ? (
          <Alert variant="destructive" className="py-2" data-testid="calendar-notice">
            {notice}
          </Alert>
        ) : null}
      </div>

      {phone ? (
        <div className="grid grid-cols-7 gap-1" role="tablist" aria-label={t.title}>
          {dates.map((d, i) => (
            <button
              key={d}
              type="button"
              role="tab"
              aria-selected={d === day}
              onClick={() => setDay(d)}
              className={cn(
                "grid min-h-11 place-items-center rounded-md text-xs font-medium",
                d === day
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:bg-muted",
              )}
            >
              <span>{da.turnus.weekdays[i]}</span>
              <span className="tabular">{Number(d.slice(8))}</span>
            </button>
          ))}
        </div>
      ) : null}

      <div className="overflow-hidden rounded-xl border bg-card">
        <div
          className="grid border-b"
          style={{ gridTemplateColumns: `3.25rem repeat(${shown.length}, minmax(0, 1fr))` }}
        >
          <div />
          {shown.map((d) => (
            <div
              key={d}
              className={cn("border-l px-2 py-2 text-sm", d === today && "bg-primary/5")}
              data-testid="calendar-day-head"
            >
              <div className={cn("font-medium", d === today && "text-primary")}>
                {da.turnus.weekdays[dates.indexOf(d)]}{" "}
                <span className="tabular">{Number(d.slice(8))}.</span>
              </div>
              <div
                className="text-xs text-muted-foreground tabular"
                data-testid="calendar-day-total"
              >
                {daily[d] ? formatMinutes(daily[d]) : "–"}
              </div>
            </div>
          ))}
        </div>
        <div
          ref={scroller}
          className="relative max-h-[70vh] overflow-y-auto"
          tabIndex={0}
          role="region"
          aria-label={t.grid}
        >
          <div
            className="grid"
            style={{
              gridTemplateColumns: `3.25rem repeat(${shown.length}, minmax(0, 1fr))`,
              height: 24 * HOUR_PX,
            }}
          >
            <div className="relative" aria-hidden>
              {Array.from({ length: 23 }, (_, h) => (
                <span
                  key={h}
                  className="absolute right-2 -translate-y-1/2 text-[11px] text-muted-foreground tabular"
                  style={{ top: (h + 1) * HOUR_PX }}
                >
                  {String(h + 1).padStart(2, "0")}:00
                </span>
              ))}
            </div>
            {shown.map((d) => (
              <div
                key={d}
                data-day={d}
                data-testid="calendar-day"
                onPointerDown={(e) => startDraw(e, d)}
                className={cn(
                  "relative cursor-crosshair select-none border-l",
                  d === today && "bg-primary/5",
                )}
                style={{
                  backgroundImage: `repeating-linear-gradient(to bottom, transparent 0, transparent ${HOUR_PX - 1}px, var(--border) ${HOUR_PX - 1}px, var(--border) ${HOUR_PX}px)`,
                }}
              >
                {d === today && now ? (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-0 z-20 h-0.5 bg-destructive"
                    style={{ top: minuteOfDay(now) * PX }}
                  />
                ) : null}
                {draw && draw.date === d ? (
                  <div
                    aria-hidden
                    className="pointer-events-none absolute inset-x-1 z-10 rounded-md border-2 border-dashed border-primary bg-primary/10"
                    style={{
                      top: Math.min(draw.anchor, draw.current) * PX,
                      height: Math.max(Math.abs(draw.current - draw.anchor), SNAP_MINUTES) * PX,
                    }}
                  />
                ) : null}
                {blocks
                  .filter((b) => b.seg.date === d)
                  .map(({ row, seg, times, live }) => (
                    <Block
                      key={`${row.entryId ?? row.shiftId}-${seg.date}`}
                      row={row}
                      seg={seg}
                      times={times}
                      live={live}
                      posting={posting}
                      onPointerDown={startDrag}
                      onOpen={() => open(row)}
                    />
                  ))}
              </div>
            ))}
          </div>
        </div>
      </div>

      <EntryDialog
        draft={draft}
        posting={posting}
        supplements={supplements}
        deviation={deviation}
        descriptionMode={descriptionMode}
        onClose={close}
      />
    </div>
  );
}

const draggable = (row: TimeRow) => row.kind === "entry" && row.status === "pending" && !!row.end;

function Block({
  row,
  seg,
  times,
  live,
  posting,
  onPointerDown,
  onOpen,
}: {
  row: TimeRow;
  seg: ReturnType<typeof segmentsOf>[number];
  times: { start: string; end: string };
  live: boolean;
  posting: PostingDimension[];
  onPointerDown: (e: React.PointerEvent<HTMLElement>, row: TimeRow, kind: Drag["kind"]) => void;
  onOpen: () => void;
}) {
  const t = da.timeCalendar;
  const planned = row.kind === "missing";
  const canDrag = draggable(row);
  const rest = currentPosting(row.postingAllocations);
  const project = postingText(rest, posting);
  const worked =
    Math.round((new Date(times.end).getTime() - new Date(times.start).getTime()) / 60_000) -
    unpaidMinutes(row.breaks);
  const height = (seg.to - seg.from) * PX;
  // Posting spans as coloured parts of the stripe (where the work was posted elsewhere).
  const spans = row.postingAllocations.flatMap((p) => {
    if (!(p.start_at && p.end_at)) return [];
    const part = segmentsOf(p.start_at, p.end_at, [seg.date])[0];
    if (!part) return [];
    const from = Math.max(part.from, seg.from);
    const to = Math.min(part.to, seg.to);
    return to > from
      ? [{ from: from - seg.from, to: to - seg.from, color: postingColor(p.values) }]
      : [];
  });
  const status = planned ? t.planned : row.status ? da.time.statuses[row.status] : "";
  const label = [timeRange(times.start, times.end), project, row.description, status]
    .filter(Boolean)
    .join(", ");

  return (
    <div
      data-daypart={daypartOf(times.start)}
      data-testid="calendar-block"
      data-entry={row.entryId ?? undefined}
      data-status={planned ? "planned" : (row.status ?? undefined)}
      className={cn(
        "group absolute inset-x-1 z-10 overflow-hidden rounded-md text-left text-xs",
        planned
          ? "border-2 border-dashed border-[var(--dp)] bg-transparent opacity-80"
          : "border bg-[var(--dp-surface)] shadow-sm",
        live && "z-30 shadow-lg ring-2 ring-primary",
        row.status === "open" && "border-primary",
      )}
      style={{ top: seg.from * PX, height: Math.max(height, 14) }}
    >
      {planned ? null : (
        <span
          aria-hidden
          className="absolute inset-y-0 left-0 w-1"
          style={{ background: stripe(postingColor(rest)) }}
        >
          {spans.map((s, i) => (
            <span
              key={i}
              className="absolute left-0 w-1"
              style={{
                top: s.from * PX,
                height: (s.to - s.from) * PX,
                background: stripe(s.color),
              }}
            />
          ))}
        </span>
      )}
      <button
        type="button"
        aria-label={label}
        onPointerDown={(e) => onPointerDown(e, row, "move")}
        onClick={(e) => {
          // Mouse clicks are handled on pointer up (they may be a drag).
          if (!canDrag || (e.nativeEvent as PointerEvent).pointerType !== "mouse") onOpen();
        }}
        className={cn(
          "absolute inset-0 flex flex-col items-start gap-0.5 py-1 pr-1.5 pl-2.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring",
          canDrag ? "cursor-grab active:cursor-grabbing" : "cursor-pointer",
          canDrag && "pointer-coarse:cursor-pointer",
        )}
      >
        <span className="flex w-full items-center gap-1 font-medium tabular">
          {timeRange(times.start, times.end)}
          {!planned && row.status !== "pending" ? (
            <Lock aria-label={t.locked} className="ml-auto size-3 shrink-0 text-muted-foreground" />
          ) : null}
        </span>
        {height >= 36 ? (
          <span className="tabular text-muted-foreground">
            {planned ? t.planned : formatMinutes(Math.max(0, worked))}
          </span>
        ) : null}
        {height >= 52 && project ? (
          <span className="line-clamp-1 font-medium">{project}</span>
        ) : null}
        {height >= 68 && row.description ? (
          <span
            className="line-clamp-2 text-muted-foreground"
            data-testid="calendar-block-description"
          >
            {row.description}
          </span>
        ) : null}
      </button>
      {canDrag && seg.first ? (
        <span
          role="presentation"
          title={t.resizeStart}
          onPointerDown={(e) => onPointerDown(e, row, "start")}
          className="absolute inset-x-0 top-0 h-1.5 cursor-ns-resize pointer-coarse:hidden"
          data-testid="calendar-resize-start"
        />
      ) : null}
      {canDrag && seg.last ? (
        <span
          role="presentation"
          title={t.resizeEnd}
          onPointerDown={(e) => onPointerDown(e, row, "end")}
          className="absolute inset-x-0 bottom-0 h-1.5 cursor-ns-resize pointer-coarse:hidden"
          data-testid="calendar-resize-end"
        />
      ) : null}
    </div>
  );
}

/** The current time, updated every minute (for open registrations and the now line). */
function useNow(): string | null {
  // Not known while rendering on the server (it would not hydrate).
  const [now, setNow] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setNow(new Date().toISOString());
    const first = setTimeout(tick, 0);
    const id = setInterval(tick, 60_000);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, []);
  return now;
}
