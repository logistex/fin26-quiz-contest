// Player part of the contest screen (PRD R-13, R-14, R-16, R-50, R-55; DESIGN 6.5).
import Link from "next/link";
import { startAttempt } from "./playerActions";

export type ContestStatus = {
  approved_count: number; started: boolean; ended: boolean; revealed: boolean;
  attempt: "none" | "in_progress" | "submitted"; is_setter: boolean;
};

export function PlayerPanel({ contestId, status, signedIn }: { contestId: string; status: ContestStatus; signedIn: boolean }) {
  const open = status.started && !status.ended;
  const enough = status.approved_count >= 5 && status.approved_count <= 20;
  return (
    <section className="card" aria-labelledby="play-title">
      <h2 id="play-title">응시</h2>
      {!signedIn && <p>응시하려면 첫 화면에서 로그인하십시오.</p>}
      {signedIn && status.attempt === "none" && (
        <>
          {!status.started && <p>대회가 시작되면 응시할 수 있습니다.</p>}
          {status.ended && <p>대회가 끝나 응시를 시작할 수 없습니다.</p>}
          {open && !enough && <p>승인한 문항이 5개 이상 20개 이하일 때만 응시할 수 있습니다(지금 {status.approved_count}개).</p>}
          {open && enough && (
            <form action={startAttempt}>
              <input type="hidden" name="contest_id" value={contestId} />
              <button data-testid="start-attempt" className="btn-primary" type="submit">응시 시작(제한 시간 5분)</button>
            </form>
          )}
        </>
      )}
      {signedIn && status.attempt === "in_progress" && (
        <p>
          <Link href={`/contests/${contestId}/attempt`}>이어 풀기</Link>
        </p>
      )}
      {signedIn && status.attempt === "submitted" && (
        <p>
          <Link data-testid="my-answers-link" href={`/contests/${contestId}/my`}>내 답안</Link>
        </p>
      )}
      <p className="actions">
        <Link data-testid="leaderboard-link" href={`/contests/${contestId}/leaderboard`}>순위표</Link>
      </p>
    </section>
  );
}
