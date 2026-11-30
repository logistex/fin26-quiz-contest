// Leaderboard, open to everyone (PRD R-23, R-32~R-35, R-57). rank, score and elapsed hold numbers only.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";

import { SessionBar } from "@/components/SessionBar";
import { getViewer } from "@/lib/viewer";
export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "순위표" };

type Row = { rank: number; name: string; score: number; elapsed: number };

export default async function LeaderboardPage({ params }: PageProps<"/contests/[id]/leaderboard">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data: contest } = await supabase.from("qz_contests").select("title").eq("id", id).maybeSingle();
  if (!contest) notFound();
  const { data } = await supabase.rpc("qz_leaderboard", { p_contest_id: id });
  const rows = (data as Row[] | null) ?? [];
  const viewer = await getViewer();
  return (
    <>
      <p className="breadcrumb">
        <Link href="/">대회 목록</Link> · <Link href={`/contests/${id}`}>대회로 돌아가기</Link>
      </p>
      <SessionBar viewer={viewer} />
      <h1>{(contest as { title: string }).title} 순위표</h1>
      <p className="lead">제한 시간 안에 제출한 응시만 보입니다. 점수가 같으면 걸린 시간이 짧은 사람이 앞섭니다.</p>
      {rows.length === 0 ? (
        <p className="card muted">아직 순위에 오른 응시가 없습니다.</p>
      ) : (
        <div className="card table-wrap"><table>
          <thead>
            <tr><th className="num">순위</th><th>이름</th><th className="num">점수</th><th className="num">걸린 시간(초)</th></tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i} data-testid="leaderboard-row">
                <td className="num" data-testid="rank">{r.rank}</td>
                <td data-testid="name">{r.name}</td>
                <td className="num" data-testid="score">{r.score}</td>
                <td className="num" data-testid="elapsed">{r.elapsed}</td>
              </tr>
            ))}
          </tbody>
        </table></div>
      )}
    </>
  );
}
