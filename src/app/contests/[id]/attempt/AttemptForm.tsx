"use client";
// Attempt screen (PRD R-17~R-21, R-24, R-27, R-56; DESIGN 6.5, 6.6). Every question on one screen;
// each choice is saved as soon as it is picked. Positions are display positions (1~4) only.
import Link from "next/link";
import { useEffect, useState } from "react";
import { saveResponse, submitAttempt } from "../playerActions";

export type AttemptQuestion = {
  question_id: string; body: string; choices: { position: number; text: string }[]; chosen_position: number | null;
};
export type AttemptData = {
  attempt_id: string; submitted: boolean; is_late: boolean; score: number | null;
  leave_count: number; remaining_seconds: number; questions: AttemptQuestion[];
};

export function AttemptForm({ contestId, data }: { contestId: string; data: AttemptData }) {
  const [chosen, setChosen] = useState<Record<string, number>>(() =>
    Object.fromEntries(data.questions.filter((q) => q.chosen_position).map((q) => [q.question_id, q.chosen_position as number])),
  );
  const [submitted, setSubmitted] = useState(data.submitted);
  const [result, setResult] = useState(
    data.submitted ? (data.is_late ? "지각: 점수는 0점입니다" : `제출: 점수는 ${data.score ?? 0}점입니다`) : "",
  );
  const [remaining, setRemaining] = useState(data.remaining_seconds);
  const [leaveCount, setLeaveCount] = useState(data.leave_count);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (submitted) return;
    const timer = setInterval(() => setRemaining((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [submitted]);

  // Leaving the screen (DESIGN 6.4): hidden tab or window blur counts once until the screen
  // is visible and focused again. The server drops a second record within 1 second.
  // A reload, an address navigation or closing the tab is not a leave (notice 2.2절 8번: another tab or window).
  // The unloading document gets pagehide first and visibilitychange(hidden) after it (run on Chromium and WebKit,
  // 2026-12-07), so nothing is counted after pagehide. pageshow clears this when the page comes back from the bfcache.
  useEffect(() => {
    if (submitted) return;
    let away = false;
    let unloading = false;
    const leave = () => {
      if (away || unloading) return;
      away = true;
      fetch(`/api/attempts/${data.attempt_id}/leave`, { method: "POST", keepalive: true })
        .then((r) => r.json())
        .then((j: { leave_count?: number }) => {
          if (typeof j.leave_count === "number") setLeaveCount(j.leave_count);
        })
        .catch(() => {});
    };
    const back = () => {
      if (document.visibilityState === "visible" && document.hasFocus()) away = false;
    };
    const onVisibility = () => (document.visibilityState === "hidden" ? leave() : back());
    const onPageHide = () => {
      unloading = true;
    };
    const onPageShow = () => {
      unloading = false;
    };
    window.addEventListener("pagehide", onPageHide);
    window.addEventListener("pageshow", onPageShow);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", leave);
    window.addEventListener("focus", back);
    return () => {
      window.removeEventListener("pagehide", onPageHide);
      window.removeEventListener("pageshow", onPageShow);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", leave);
      window.removeEventListener("focus", back);
    };
  }, [submitted, data.attempt_id]);

  async function pick(questionId: string, position: number) {
    setChosen((c) => ({ ...c, [questionId]: position }));
    const message = await saveResponse(data.attempt_id, questionId, position);
    if (message) setResult(message);
  }

  async function submit() {
    setBusy(true);
    const r = await submitAttempt(data.attempt_id);
    setBusy(false);
    setResult(r.result);
    if (r.submitted) setSubmitted(true);
  }

  const unanswered = data.questions.length - Object.keys(chosen).length;
  const mm = String(Math.floor(remaining / 60));
  const ss = String(remaining % 60).padStart(2, "0");

  return (
    <>
      <div className="attempt-bar">
        {!submitted ? <strong className="num">남은 시간 {mm}분 {ss}초</strong> : <strong>제출함</strong>}
        <span className="meta">응시 화면을 {leaveCount}번 벗어났습니다. 이 횟수는 출제자에게 보입니다.</span>
      </div>
      {!submitted && <p className="hint">시간이 지나도 낼 수 있으나 지각으로 0점입니다.</p>}
      {data.questions.map((q, i) => (
        <fieldset key={q.question_id} data-testid="attempt-question" disabled={submitted}>
          <legend>{i + 1}. {q.body}</legend>
          {q.choices.map((c) => (
            <label key={c.position} data-testid="answer-choice" className="choice">
              <input
                type="radio"
                name={`q-${q.question_id}`}
                value={c.position}
                checked={chosen[q.question_id] === c.position}
                onChange={() => pick(q.question_id, c.position)}
              />
              {c.text}
            </label>
          ))}
        </fieldset>
      ))}
      <p className="actions">
        <button data-testid="submit-answers" className="btn-primary" type="button" onClick={submit} disabled={submitted || busy}>
          {busy ? "내는 중" : "답안 제출"}
        </button>
        {!submitted && <span className="meta">답하지 않은 문항 {unanswered}개</span>}
      </p>
      <p data-testid="result" role="status" className={`result${/^(막힘|실패):/.test(result) ? " is-error" : ""}`}>{result}</p>
      {submitted && (
        <p className="actions">
          <Link data-testid="my-answers-link" href={`/contests/${contestId}/my`}>내 답안</Link>{" "}
          <Link data-testid="leaderboard-link" href={`/contests/${contestId}/leaderboard`}>순위표</Link>
        </p>
      )}
    </>
  );
}
