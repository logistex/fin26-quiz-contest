"use client";
// `result` on the contest screen. The message stays on screen; the one-time cookie is cleared in the
// background through a route handler (no redraw), so a reload shows nothing (review log F-30, F-31).
import { useEffect } from "react";

export function ResultMessage({ contestId, message }: { contestId: string; message: string }) {
  useEffect(() => {
    if (message) void fetch(`/api/contests/${contestId}/result`, { method: "POST" }).catch(() => {});
  }, [contestId, message]);
  return (
    <p data-testid="result" role="status" className={`result${/^(막힘|실패):/.test(message) ? " is-error" : ""}`}>
      {message}
    </p>
  );
}
