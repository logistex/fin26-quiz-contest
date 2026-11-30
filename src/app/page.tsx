// First screen: login, contest list, and contest-new for setters (PRD R-49, R-52, DESIGN 6.1).
import Link from "next/link";
import { redirect } from "next/navigation";
import { ContestList } from "@/components/ContestList";
import { LoginForm } from "@/components/LoginForm";
import { LogoutButton } from "@/components/LogoutButton";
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
      {viewer.profile ? (
        <p>
          {viewer.profile.display_name}({viewer.profile.role === "setter" ? "출제자" : "응시자"})로 로그인했습니다.{" "}
          <LogoutButton />
        </p>
      ) : (
        <LoginForm />
      )}
      {viewer.profile?.role === "setter" && (
        <p>
          <Link data-testid="contest-new" href="/contests/new">
            새 대회 열기
          </Link>
        </p>
      )}
      <section aria-labelledby="contests-title">
        <h2 id="contests-title">대회</h2>
        <ContestList rows={main} />
      </section>
      {tests.length > 0 && (
        <section aria-labelledby="test-contests-title">
          <h2 id="test-contests-title">시험용 대회</h2>
          <ContestList rows={tests} />
        </section>
      )}
    </>
  );
}
