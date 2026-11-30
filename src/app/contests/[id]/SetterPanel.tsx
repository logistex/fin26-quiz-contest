// Setter part of the contest screen (PRD R-08~R-10, R-15, R-26, R-51, R-54, R-60; DESIGN 6.5, 6.6).
import Link from "next/link";
import { approveQuestion, deleteQuestion, saveQuestion, saveSource } from "./actions";
import { AiDraftButton } from "./AiDraftButton";
import { formatKst } from "@/lib/time";

export type SetterQuestion = {
  id: string; body: string; choices: string[]; correct_choice: number | null; approved: boolean;
  criterion: string; evidence: string; evidence_source: string; origin: "manual" | "ai";
};
export type SetterAttempt = {
  display_name: string; started_at: string; submitted_at: string | null; score: number | null;
  is_late: boolean; leave_count: number;
};
export type SetterData = { source: string | null; questions: SetterQuestion[]; attempts: SetterAttempt[] };

export function SetterPanel({ contestId, started, data, edit, focusManual }: {
  contestId: string; started: boolean; data: SetterData; edit: SetterQuestion | null; focusManual: boolean;
}) {
  const drafts = data.questions.filter((q) => !q.approved);
  const approved = data.questions.filter((q) => q.approved);
  return (
    <>
      {!started && (
        <form className="card">
          <h2>자료</h2>
          <input type="hidden" name="contest_id" value={contestId} />
          <input type="hidden" name="question_id" value={edit?.id ?? ""} />
          <label>
            자료(문항의 근거 문장을 따올 글)
            <textarea data-testid="source-text" name="source" rows={6} maxLength={20000} defaultValue={data.source ?? ""} />
          </label>
          <div className="actions">
            <button data-testid="source-save" formAction={saveSource}>자료 저장</button>
            <AiDraftButton contestId={contestId} />
          </div>
          <h2>{edit ? "초안 고치기" : "문항 넣기"}</h2>
          <label>
            본문
            <textarea data-testid="question-body" name="body" rows={3} maxLength={1000} defaultValue={edit?.body ?? ""} autoFocus={focusManual} />
          </label>
          {[1, 2, 3, 4].map((n) => (
            <label key={n}>
              선택지 {n}
              <input data-testid={`question-choice-${n}`} name={`choice_${n}`} maxLength={200} defaultValue={edit?.choices[n - 1] ?? ""} />
            </label>
          ))}
          <label>
            정답 번호(1~4)
            <input data-testid="question-correct" name="correct" type="text" inputMode="numeric" maxLength={1} defaultValue={edit?.correct_choice ?? ""} />
          </label>
          <label>
            판단 기준(최상급 표현이 있으면 무엇으로, 언제 기준인지 적음)
            <input data-testid="question-criterion" name="criterion" maxLength={1000} defaultValue={edit?.criterion ?? ""} />
          </label>
          <label>
            근거 문장(자료에서 그대로 따옴)
            <textarea data-testid="question-evidence" name="evidence" rows={2} maxLength={1000} defaultValue={edit?.evidence ?? ""} />
          </label>
          <label>
            근거의 출처(자료를 어디서 가져왔는지)
            <input data-testid="question-evidence-source" name="evidence_source" maxLength={1000} defaultValue={edit?.evidence_source ?? ""} />
          </label>
          <div className="actions">
            <button data-testid="question-save" className="btn-primary" formAction={saveQuestion}>{edit ? "초안 고쳐 저장" : "초안 저장"}</button>
            {edit && <Link href={`/contests/${contestId}`}>고치기 그만두기</Link>}
          </div>
        </form>
      )}
      {started && <p className="card muted">대회가 시작되어 문항과 자료를 고칠 수 없습니다.</p>}

      <section className="card" aria-labelledby="drafts-title">
        <h2 id="drafts-title">초안({drafts.length}개)</h2>
        {drafts.length === 0 ? <p className="muted">초안이 없습니다.</p> : (
          <ul className="list-plain">
            {drafts.map((q) => (
              <li key={q.id}>
                <QuestionView q={q} />
                {!started && (
                  <form className="actions">
                    <input type="hidden" name="contest_id" value={contestId} />
                    <input type="hidden" name="question_id" value={q.id} />
                    <button data-testid="question-approve" formAction={approveQuestion}>승인</button>
                    <Link href={`/contests/${contestId}?edit=${q.id}`}>고치기</Link>
                    <button formAction={deleteQuestion}>삭제</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="approved-title">
        <h2 id="approved-title">승인한 문항({approved.length}개)</h2>
        {approved.length > 20 && <p>승인한 문항이 20개를 넘으면 응시를 시작할 수 없습니다.</p>}
        {approved.length < 5 && <p>승인한 문항이 5개 이상이어야 응시를 시작할 수 있습니다.</p>}
        {approved.length === 0 ? <p className="muted">승인한 문항이 없습니다.</p> : (
          <ul className="list-plain">
            {approved.map((q) => (
              <li key={q.id}>
                <QuestionView q={q} />
                {!started && (
                  <form className="actions">
                    <input type="hidden" name="contest_id" value={contestId} />
                    <input type="hidden" name="question_id" value={q.id} />
                    <button formAction={deleteQuestion}>삭제</button>
                  </form>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card" aria-labelledby="attempts-title">
        <h2 id="attempts-title">응시 목록</h2>
        {data.attempts.length === 0 ? <p className="muted">아직 응시가 없습니다.</p> : (
          <div className="table-wrap"><table>
            <thead>
              <tr><th>이름</th><th>시작</th><th>제출</th><th className="num">점수</th><th className="num">화면 이탈</th></tr>
            </thead>
            <tbody>
              {data.attempts.map((a, i) => (
                <tr key={i}>
                  <td>{a.display_name}</td>
                  <td>{formatKst(a.started_at)}</td>
                  <td>{a.submitted_at ? `${formatKst(a.submitted_at)}${a.is_late ? "(지각)" : ""}` : "제출 안 함"}</td>
                  <td className="num">{a.score ?? "-"}</td>
                  <td className="num" data-testid="leave-count">{a.leave_count}</td>
                </tr>
              ))}
            </tbody>
          </table></div>
        )}
      </section>
    </>
  );
}

function QuestionView({ q }: { q: SetterQuestion }) {
  return (
    <div>
      <p>{q.body}({q.origin === "ai" ? "AI 초안" : "손으로 넣음"})</p>
      <ol>
        {q.choices.map((c, i) => (
          <li key={i}>{c}{q.correct_choice === i + 1 ? "(정답)" : ""}</li>
        ))}
      </ol>
      <p className="meta">판단 기준: {q.criterion || "없음"} · 근거: {q.evidence || "없음"} · 출처: {q.evidence_source || "없음"}</p>
    </div>
  );
}
