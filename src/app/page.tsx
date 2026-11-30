// First screen: login fields (P-03). The contest list is added in P-05.
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/LoginForm";
import { LogoutButton } from "@/components/LogoutButton";
import { getViewer } from "@/lib/viewer";

export const dynamic = "force-dynamic";

export default async function Home() {
  const viewer = await getViewer();
  if (viewer.userId && !viewer.profile) redirect("/role");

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
      <p>대회 목록은 준비 중입니다.</p>
    </>
  );
}
