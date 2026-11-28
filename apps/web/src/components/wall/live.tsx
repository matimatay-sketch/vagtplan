"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

/** Fetches the screen again every minute, so new or moved shifts appear by themselves. */
export function WallRefresh({ seconds = 60 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const id = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(id);
  }, [router, seconds]);
  return null;
}

/** The time of day, large, in the organization's time zone. */
export function WallClock({ timeZone, initial }: { timeZone: string; initial: string }) {
  const [text, setText] = useState(initial);
  useEffect(() => {
    const f = new Intl.DateTimeFormat("da-DK", { hour: "2-digit", minute: "2-digit", timeZone });
    const tick = () => setText(f.format(new Date()));
    const id = setInterval(tick, 10_000);
    return () => clearInterval(id);
  }, [timeZone]);
  return (
    <time className="font-display text-6xl font-semibold tabular text-white sm:text-7xl">
      {text}
    </time>
  );
}
