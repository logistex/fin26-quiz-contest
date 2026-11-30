"use client";
import { useActionState } from "react";
import { createContest, type NewContestState } from "./actions";

export function NewContestForm() {
  const [state, action, pending] = useActionState<NewContestState, FormData>(createContest, { result: "" });
  return (
    <form action={action} className="card narrow">
      <label>
        대회 이름
        <input data-testid="contest-title" name="title" maxLength={100} required />
      </label>
      <label>
        시작 시각(한국 시각)
        <input data-testid="contest-starts" name="starts_at" type="datetime-local" required />
      </label>
      <label>
        종료 시각(한국 시각)
        <input data-testid="contest-ends" name="ends_at" type="datetime-local" required aria-describedby="length-help" />
      </label>
      <p id="length-help" className="hint">대회 길이는 6분 이상 24시간 이하입니다. 시작 시각은 지금 이후여야 합니다.</p>
      <label>
        자료(문항의 근거 문장을 따올 글)
        <textarea data-testid="source-text" name="source" rows={8} maxLength={20000} />
      </label>
      <button data-testid="contest-save" className="btn-primary" type="submit" disabled={pending}>
        {pending ? "여는 중" : "대회 열기"}
      </button>
      <p data-testid="result" role="status" className={`result${/^(막힘|실패):/.test(state.result) ? " is-error" : ""}`}>{state.result}</p>
    </form>
  );
}
