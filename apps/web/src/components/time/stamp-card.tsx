"use client";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeftRight, CloudOff, LogIn, LogOut, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import { NativeSelect } from "@/components/ui/native-select";
import { Input } from "@/components/ui/input";
import type { PostingDimension } from "@/lib/domain/posting";
import { syncStampsAction } from "@/lib/actions/time";
import {
  QUEUE_KEY,
  applyResults,
  enqueue,
  parseQueue,
  forOwner,
  stampState,
  type QueuedStamp,
} from "@/lib/domain/stamp-queue";
import { localParts } from "@/lib/domain/schedule-time";
import { stampQuestion, type DeviationReason } from "@/lib/domain/deviation";
import { currentPosition } from "@/lib/geolocation";
import type { DescriptionMode } from "@/lib/forms/time-tracking";
import { formatMinutes } from "@vagtplan/rules-engine";
import { da } from "@/lib/i18n/da";
import { cn } from "@/lib/utils";

// localStorage-backed queue shared by all stamp cards in the tab.
const listeners = new Set<() => void>();
let cachedRaw: string | null | undefined;
let cachedQueue: QueuedStamp[] = [];
function readQueue(): QueuedStamp[] {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(QUEUE_KEY);
  } catch {
    raw = null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    cachedQueue = parseQueue(raw);
  }
  return cachedQueue;
}
function writeQueue(q: QueuedStamp[]) {
  try {
    window.localStorage.setItem(QUEUE_KEY, JSON.stringify(q));
  } catch {
    // Private mode: the queue only lives in memory.
    cachedRaw = JSON.stringify(q);
    cachedQueue = q;
  }
  listeners.forEach((l) => l());
}
const subscribe = (l: () => void) => {
  listeners.add(l);
  const onStorage = (e: StorageEvent) => e.key === QUEUE_KEY && l();
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(l);
    window.removeEventListener("storage", onStorage);
  };
};
const EXPLAINED_KEY = "turnus.location-explained";
function locationExplained(): boolean {
  try {
    return localStorage.getItem(EXPLAINED_KEY) === "1";
  } catch {
    return false;
  }
}
function rememberLocationExplained() {
  try {
    localStorage.setItem(EXPLAINED_KEY, "1");
  } catch {
    // Private mode: the explanation is shown again next time.
  }
}

const EMPTY: QueuedStamp[] = [];

export function StampCard({
  organizationId,
  employeeId,
  openSince,
  disabled,
  posting = [],
  reasons = [],
  thresholdMinutes = 5,
  stampPlans = [],
  openPlan = null,
  requireLocation = false,
  openPosting = null,
  openDescription = null,
  canSwitch = false,
  descriptionMode = "off",
}: {
  organizationId: string;
  /** The signed-in employee: queued stamps of anyone else on the device are not sent. */
  employeeId: string;
  /** Start of the open registration on the server, if stamped in. */
  openSince: string | null;
  disabled?: boolean;
  /** Posting the employee may choose when stamping in (values available to them). */
  posting?: PostingDimension[];
  /** Deviation reasons the employee may choose. */
  reasons?: Pick<DeviationReason, "id" | "name" | "applies_to">[];
  thresholdMinutes?: number;
  /** Published shifts the employee may stamp in to (start/end). */
  stampPlans?: { start: string; end: string }[];
  /** The plan of the open registration (for stamping out). */
  openPlan?: { start: string; end: string } | null;
  /** The organization only accepts stamps at a workplace: the position goes with the stamp. */
  requireLocation?: boolean;
  /** What the open registration is posted on now (fx "Projekt P-7"), for "Skift projekt". */
  openPosting?: string | null;
  /** The open registration's description. */
  openDescription?: string | null;
  /** The organization lets employees switch project without stamping out. */
  canSwitch?: boolean;
  /** Whether the work is described when stamping in (Opsætning → Tidsregistrering). */
  descriptionMode?: DescriptionMode;
}) {
  const t = da.time;
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [description, setDescription] = useState("");
  // "Skift projekt": the new posting and an optional description of the new task.
  const [switching, setSwitching] = useState(false);
  const [switchChoice, setSwitchChoice] = useState<Record<string, string>>({});
  const [switchDescription, setSwitchDescription] = useState("");
  const describe = descriptionMode !== "off";
  const needsDescription = descriptionMode === "required";
  const router = useRouter();
  const queue = useSyncExternalStore(subscribe, readQueue, () => EMPTY);
  // The last stamp the server confirmed, until the page has reloaded the server state
  // (otherwise the card flips back for a moment after the queue is emptied).
  const [ack, setAck] = useState<{ action: "in" | "out"; at: string } | null>(null);
  const [seenOpenSince, setSeenOpenSince] = useState(openSince);
  if (seenOpenSince !== openSince) {
    setSeenOpenSince(openSince);
    setAck(null);
  }
  const serverOpen = ack ? (ack.action === "in" ? ack.at : null) : openSince;
  const state = stampState({ openSince: serverOpen }, queue, organizationId, employeeId);
  const [message, setMessage] = useState<{ text: string; tone: "info" | "error" } | null>(null);
  const syncing = useRef(false);

  const flush = useCallback(async () => {
    if (syncing.current) return;
    syncing.current = true;
    try {
      // Stamps made while a batch is being sent (e.g. out right after in) go in the next round.
      for (let round = 0; round < 5; round++) {
        const pending = forOwner(readQueue(), organizationId, employeeId);
        if (pending.length === 0) break;
        try {
          const results = await syncStampsAction(pending);
          const okIds = new Set(results.filter((r) => r.status === "ok").map((r) => r.clientId));
          const last = [...pending]
            .reverse()
            .find((x) => okIds.has(x.clientId) && x.action !== "switch");
          if (last && last.action !== "switch") setAck({ action: last.action, at: last.at });
          const { remaining, rejected } = applyResults(readQueue(), results);
          writeQueue(remaining);
          if (rejected.length)
            setMessage({
              text: t.rejected[rejected[0]!.reason] ?? t.rejected.unknown!,
              tone: "error",
            });
          else if (results.length) setMessage({ text: t.synced, tone: "info" });
          if (results.length) router.refresh();
        } catch {
          // Offline or the server could not be reached: keep the queue.
          setMessage({ text: t.savedOffline, tone: "info" });
          break;
        }
      }
    } finally {
      syncing.current = false;
    }
  }, [organizationId, employeeId, router, t]);

  // Send anything left in the queue on load and whenever the network returns.
  useEffect(() => {
    const first = window.setTimeout(() => void flush(), 0);
    const onOnline = () => void flush();
    window.addEventListener("online", onOnline);
    return () => {
      window.clearTimeout(first);
      window.removeEventListener("online", onOnline);
    };
  }, [flush]);

  // A reason is asked before the stamp is saved when the time deviates from the shift.
  const [asking, setAsking] = useState<{
    action: "in" | "out";
    at: string;
    question: NonNullable<
      ReturnType<typeof stampQuestion<Pick<DeviationReason, "id" | "name" | "applies_to">>>
    >;
  } | null>(null);
  const [reasonId, setReasonId] = useState("");
  type Pending = {
    action: "in" | "out" | "switch";
    at: string;
    reason?: { id: string; at: "start" | "end" };
  };
  // The first time the position is needed, the employee is told why (once per device).
  const [explaining, setExplaining] = useState<Pending | null>(null);
  const [locating, setLocating] = useState(false);
  const enqueueStamp = async ({ action, at, reason }: Pending) => {
    setAsking(null);
    setReasonId("");
    let position: QueuedStamp["position"];
    // Switching project is not a stamp: no position is needed.
    if (requireLocation && action !== "switch") {
      setLocating(true);
      setMessage({ text: t.locating, tone: "info" });
      const r = await currentPosition();
      setLocating(false);
      if (!r.ok) {
        setMessage({
          text: r.reason === "denied" ? t.locationDenied : t.locationUnavailable,
          tone: "error",
        });
        return;
      }
      position = { latitude: r.latitude, longitude: r.longitude, accuracy: r.accuracy };
    }
    writeQueue(
      enqueue(readQueue(), {
        clientId: crypto.randomUUID(),
        action,
        at,
        organizationId,
        employeeId,
        ...(action === "in" && Object.keys(choice).length ? { posting: choice } : {}),
        ...(action === "switch" ? { posting: switchChoice } : {}),
        ...(action === "in" && description.trim() ? { description: description.trim() } : {}),
        ...(action === "switch" && switchDescription.trim()
          ? { description: switchDescription.trim() }
          : {}),
        ...(reason ? { reasonId: reason.id, reasonAt: reason.at } : {}),
        ...(position ? { position } : {}),
      }),
    );
    setMessage(null);
    if (action === "in") setDescription("");
    if (action === "switch") {
      setSwitching(false);
      setSwitchChoice({});
      setSwitchDescription("");
    }
    void flush();
  };
  const save = (action: "in" | "out", at: string, reason?: { id: string; at: "start" | "end" }) => {
    if (requireLocation && !locationExplained()) {
      setAsking(null);
      setExplaining({ action, at, ...(reason ? { reason } : {}) });
      return;
    }
    void enqueueStamp({ action, at, ...(reason ? { reason } : {}) });
  };
  const stamp = (action: "in" | "out") => {
    const at = new Date().toISOString();
    const question = stampQuestion(
      action,
      at,
      { candidates: stampPlans, openPlan },
      reasons,
      thresholdMinutes,
    );
    if (question) {
      setAsking({ action, at, question });
      // One possible reason: chosen already, so a single tap confirms.
      setReasonId(question.options.length === 1 ? question.options[0]!.id : "");
    } else save(action, at);
  };
  const r = da.deviationReasons;
  // The question gets focus, so keyboard and screen reader users land on it.
  const questionRef = useRef<HTMLFieldSetElement>(null);
  useEffect(() => {
    if (asking) questionRef.current?.querySelector<HTMLInputElement>("input")?.focus();
  }, [asking]);

  return (
    <div
      className={cn(
        "rounded-2xl border p-5 shadow-sm",
        state.in ? "border-primary/40 bg-primary/5" : "bg-card",
      )}
      data-testid="stamp-card"
    >
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-muted-foreground">{t.title}</p>
          <p className="text-xl font-semibold" data-testid="stamp-status">
            {state.in && state.since
              ? t.stampedInSince(localParts(state.since).time)
              : t.notStampedIn}
          </p>
          {state.pending > 0 ? (
            <p
              className="mt-1 flex items-center gap-1.5 text-xs text-warning-foreground"
              data-testid="stamp-queue"
            >
              <CloudOff className="size-3.5" /> {t.queued(state.pending)}
            </p>
          ) : null}
        </div>
        {!state.in && (posting.length || describe) ? (
          <div className="flex flex-wrap gap-2" data-testid="stamp-posting">
            <PostingSelects posting={posting} value={choice} onChange={setChoice} />
            {describe ? (
              <Input
                aria-label={t.descriptionLabel}
                placeholder={
                  descriptionMode === "required" ? t.descriptionRequired : t.descriptionPlaceholder
                }
                className="w-full sm:w-64"
                maxLength={500}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                data-testid="stamp-description"
              />
            ) : null}
          </div>
        ) : null}
        {asking || explaining ? null : state.in ? (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            {canSwitch && posting.length && !switching ? (
              <Button
                size="lg"
                variant="outline"
                className="flex-1 sm:flex-none pointer-coarse:h-14 pointer-coarse:text-base"
                disabled={disabled}
                onClick={() => setSwitching(true)}
              >
                <ArrowLeftRight /> {t.switchProject}
              </Button>
            ) : null}
            <Button
              size="lg"
              className="flex-1 sm:flex-none pointer-coarse:h-14 pointer-coarse:text-base"
              variant="outline"
              disabled={disabled || locating}
              onClick={() => stamp("out")}
            >
              <LogOut /> {t.stampOut}
            </Button>
          </div>
        ) : (
          <Button
            size="lg"
            className="w-full sm:w-auto pointer-coarse:h-14 pointer-coarse:text-base"
            disabled={disabled || locating || (needsDescription && !description.trim())}
            onClick={() => stamp("in")}
          >
            <LogIn /> {t.stampIn}
          </Button>
        )}
      </div>
      {state.in && (openPosting || openDescription) && !switching ? (
        <p className="mt-2 text-sm text-muted-foreground" data-testid="stamp-current">
          {[openPosting, openDescription].filter(Boolean).join(" · ")}
        </p>
      ) : null}
      {switching && state.in ? (
        <fieldset
          className="mt-4 grid gap-3 rounded-xl border bg-card p-4"
          data-testid="stamp-switch"
        >
          <legend className="float-left w-full font-medium">{t.switchTitle}</legend>
          <div className="flex flex-wrap gap-2">
            <PostingSelects posting={posting} value={switchChoice} onChange={setSwitchChoice} />
            {describe ? (
              <Input
                aria-label={t.descriptionLabel}
                placeholder={
                  descriptionMode === "required" ? t.descriptionRequired : t.descriptionPlaceholder
                }
                className="w-full sm:w-64"
                maxLength={500}
                value={switchDescription}
                onChange={(e) => setSwitchDescription(e.target.value)}
              />
            ) : null}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={
                Object.keys(switchChoice).length === 0 ||
                (needsDescription && !switchDescription.trim())
              }
              onClick={() => void enqueueStamp({ action: "switch", at: new Date().toISOString() })}
            >
              <ArrowLeftRight /> {t.switchConfirm}
            </Button>
            <Button variant="ghost" onClick={() => setSwitching(false)}>
              {r.cancel}
            </Button>
          </div>
        </fieldset>
      ) : null}
      {asking ? (
        <fieldset
          className="mt-4 grid gap-3 rounded-xl border bg-card p-4"
          data-testid="stamp-reason"
          ref={questionRef}
        >
          {/* Floated, so the question sits inside the box instead of on its border. */}
          <legend className="float-left w-full font-medium">
            {asking.question.at === "start"
              ? r.startReasonFor[asking.question.situation]!(formatMinutes(asking.question.minutes))
              : r.endReasonFor[asking.question.situation]!(formatMinutes(asking.question.minutes))}
          </legend>
          <div className="grid gap-1">
            {asking.question.options.map((o) => (
              <label
                key={o.id}
                className="flex min-h-9 cursor-pointer items-center gap-2 text-sm pointer-coarse:min-h-11"
              >
                <input
                  type="radio"
                  name="stamp-reason"
                  className="size-4 accent-primary"
                  value={o.id}
                  checked={reasonId === o.id}
                  onChange={() => setReasonId(o.id)}
                />
                {o.name}
              </label>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              disabled={!reasonId}
              onClick={() =>
                save(asking.action, asking.at, { id: reasonId, at: asking.question.at })
              }
            >
              {asking.action === "in" ? <LogIn /> : <LogOut />}
              {asking.action === "in" ? r.confirmIn : r.confirmOut}
            </Button>
            <Button variant="ghost" onClick={() => setAsking(null)}>
              {r.cancel}
            </Button>
          </div>
        </fieldset>
      ) : null}
      {explaining ? (
        <div
          className="mt-4 grid gap-3 rounded-xl border bg-card p-4"
          data-testid="location-explain"
        >
          <p className="flex items-center gap-2 font-medium">
            <MapPin className="size-4 text-primary" aria-hidden /> {t.locationExplainTitle}
          </p>
          <p className="text-sm text-muted-foreground">{t.locationExplain}</p>
          <div className="flex flex-wrap gap-2">
            <Button
              onClick={() => {
                rememberLocationExplained();
                const p = explaining;
                setExplaining(null);
                void enqueueStamp(p);
              }}
            >
              {t.locationContinue}
            </Button>
            <Button variant="ghost" onClick={() => setExplaining(null)}>
              {t.locationCancel}
            </Button>
          </div>
        </div>
      ) : null}
      {message ? (
        <p
          role="status"
          className={cn(
            "mt-3 text-sm",
            message.tone === "error" ? "text-destructive" : "text-muted-foreground",
          )}
        >
          {message.text}
        </p>
      ) : null}
    </div>
  );
}

/** One select per posting dimension (fx Projekt), "as planned" when empty. */
function PostingSelects({
  posting,
  value,
  onChange,
}: {
  posting: PostingDimension[];
  value: Record<string, string>;
  onChange: (next: Record<string, string>) => void;
}) {
  return posting.map((d) => (
    <NativeSelect
      key={d.id}
      aria-label={`${da.posting.stampChoice}: ${d.name}`}
      className="w-48"
      value={value[d.id] ?? ""}
      onChange={(e) => {
        const next = { ...value };
        if (e.target.value) next[d.id] = e.target.value;
        else delete next[d.id];
        onChange(next);
      }}
    >
      <option value="">
        {d.name}: {da.posting.asPlanned}
      </option>
      {d.values.map((v) => (
        <option key={v.id} value={v.id}>
          {v.code} · {v.name}
        </option>
      ))}
    </NativeSelect>
  ));
}
