// First screen: login, contest list, and contest-new for setters (PRD R-49, R-52, DESIGN 6.1).
import Link from "next/link";
import { redirect } from "next/navigation";
import { ContestList } from "@/components/ContestList";
import { LoginForm } from "@/components/LoginForm";
import { SessionBar } from "@/components/SessionBar";
import { listContests } from "@/lib/contests";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export default async function Home() {
  const viewer = await getViewer();
  if (viewer.userId && !viewer.profile) redirect("/role");
  const { main, tests } = await listContests();

  return (
    <>
      <h1>대회 목록</h1>
      <p className="lead">출제자가 대회를 열고, 응시자는 5분 안에 풀며, 누구나 순위표를 볼 수 있습니다.</p>
      {viewer.profile ? <SessionBar viewer={viewer} /> : <LoginForm />}
      {viewer.profile?.role === "setter" && (
        <p>
          <Link data-testid="contest-new" href="/contests/new" className="btn-primary">
            새 대회 열기
          </Link>
        </p>
      )}
      <section className="card" aria-labelledby="contests-title">
        <h2 id="contests-title">대회</h2>
        <ContestList rows={main} />
      </section>
      {tests.length > 0 && (
        <section className="card" aria-labelledby="test-contests-title">
          <h2 id="test-contests-title">시험용 대회 {tests.length}개</h2>
          <p className="meta">자동 시험이 만든 대회입니다. 목록 안에서 스크롤하면 모두 볼 수 있습니다.</p>
          {/* Display only: every contest-link stays in the DOM and visible inside the scroll area (PRD R-49). */}
          <div className="scroll-list" role="group" aria-label="시험용 대회 목록" tabIndex={0}>
            <ContestList rows={tests} />
          </div>
        </section>
      )}
    </>
  );
}
