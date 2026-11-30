"use client";
// `result` on the contest screen. The message is shown once; then the one-time cookie is cleared.
import { useEffect } from "react";
import { consumeFlash } from "./flashActions";

export function ResultMessage({ contestId, message }: { contestId: string; message: string }) {
  useEffect(() => {
    if (message) void consumeFlash(contestId);
  }, [contestId, message]);
  return (
    <p data-testid="result" role="status">
      {message}
    </p>
  );
}
