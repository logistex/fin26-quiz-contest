"use client";
// 2026-12-07 22:21 KST
// Redraws the contest screen once just after the start time and once just after the end time, so an open
// screen changes from 「예정」 to 「진행 중」 to 「끝남」 without a reload (DESIGN 6.1, review log O-108 ⑥).
// Display only: the server and the DB still decide every rule with their own clock. The props are the
// milliseconds left as the server counted them, so a wrong browser clock does not matter. No polling.
import { useEffect } from "react";
import { useRouter } from "next/navigation";

const MARGIN_MS = 1000; // ask a little after the moment, so the server has passed it too
const MAX_TIMEOUT_MS = 2_147_483_647; // setTimeout's limit (about 24.8 days); a longer wait is not armed

export function RefreshAtBoundary({ startsInMs, endsInMs }: { startsInMs: number; endsInMs: number }) {
  const router = useRouter();
  useEffect(() => {
    const armedAt = Date.now(); // only differences of the browser clock are used
    let waits = [startsInMs, endsInMs].filter((ms) => ms > 0 && ms + MARGIN_MS <= MAX_TIMEOUT_MS).map((ms) => ms + MARGIN_MS);
    if (waits.length === 0) return;
    // Drops every wait that is over and redraws once if there was one.
    const run = (elapsed: number) => {
      const left = waits.filter((w) => w > elapsed);
      if (left.length === waits.length) return;
      waits = left;
      router.refresh();
    };
    const timers = waits.map((w) => setTimeout(() => run(Math.max(w, Date.now() - armedAt)), w));
    // A hidden tab can hold timers back: check again when the tab is shown.
    const onVisible = () => {
      if (document.visibilityState === "visible") run(Date.now() - armedAt);
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      timers.forEach(clearTimeout);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [router, startsInMs, endsInMs]);
  return null;
}
