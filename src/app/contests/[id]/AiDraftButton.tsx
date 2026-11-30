"use client";
// ai-draft button (PRD R-39, R-41). Sends the current source text; on failure the page shows
// 「실패: …」 in `result` and moves focus to the manual question fields.
import { useRouter } from "next/navigation";
import { useState } from "react";

export function AiDraftButton({ contestId }: { contestId: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  async function onClick() {
    const source = (document.querySelector('[data-testid="source-text"]') as HTMLTextAreaElement | null)?.value ?? "";
    setBusy(true);
    let result = "";
    try {
      const res = await fetch(`/api/contests/${contestId}/ai-draft`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source }),
      });
      result = ((await res.json()) as { result?: string }).result ?? "";
    } catch {
      result = "실패: AI 서비스에 연결하지 못함. 아래 칸에 손으로 문항을 넣을 수 있습니다";
    }
    setBusy(false);
    router.push(result ? `/contests/${contestId}?r=${encodeURIComponent(result)}` : `/contests/${contestId}`);
    router.refresh();
  }

  return (
    <button data-testid="ai-draft" type="button" onClick={onClick} disabled={busy}>
      {busy ? "AI 초안을 만드는 중" : "AI 초안 만들기"}
    </button>
  );
}
