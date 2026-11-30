// My answers (PRD R-22, R-29~R-31). Before the reveal time nothing inside my-answer-row says
// what the correct answer is or whether a choice was right (R-30).
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { formatKst } from "@/lib/time";
import { getViewer } from "@/lib/viewer";

import { SessionBar } from "@/components/SessionBar";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "내 답안" };

type MyAnswers = {
  score: number; is_late: boolean; revealed: boolean; reveal_at: string;
  answers: { body: string; my_choice: string | null; correct_choice: string | null }[];
};

export default async function MyAnswersPage({ params }: PageProps<"/contests/[id]/my">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const viewer = await getViewer();
  if (!viewer.profile) redirect("/");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_my_answers", { p_contest_id: id });
  if (error || !data) redirect(`/contests/${id}`);
  const my = data as MyAnswers;
  return (
    <>
      <p className="breadcrumb">
        <Link href="/">대회 목록</Link> · <Link href={`/contests/${id}`}>대회로 돌아가기</Link>
      </p>
      <SessionBar viewer={viewer} />
      <h1>내 답안</h1>
      <section data-testid="my-answers" className="card">
        <p>
          점수 <strong className="num" data-testid="my-score">{my.score}</strong>
          {my.is_late ? "(지각 제출이라 0점)" : ""}
        </p>
        {!my.revealed && <p className="hint">문항별 결과는 {formatKst(my.reveal_at)}(한국 시각)부터 볼 수 있습니다.</p>}
        <ol className="list-plain">
          {my.answers.map((a, i) => (
            <li key={i} data-testid="my-answer-row">
              <p>{a.body}</p>
              <p>
                고른 선택지: <span data-testid="my-choice">{a.my_choice ?? "고르지 않음"}</span>
              </p>
              {my.revealed && a.correct_choice !== null && (
                <p>
                  정답: <span data-testid="correct-choice">{a.correct_choice}</span>
                </p>
              )}
            </li>
          ))}
        </ol>
      </section>
      <p className="actions">
        <Link data-testid="leaderboard-link" href={`/contests/${id}/leaderboard`}>순위표</Link>
      </p>
    </>
  );
}
