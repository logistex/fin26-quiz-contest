// Role selection after the first login (PRD R-03, R-04). Only for signed-in users without a profile.
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { SessionBar } from "@/components/SessionBar";
import { RoleForm } from "./RoleForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "역할 선택" };

export default async function RolePage() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/");
  if (viewer.profile) redirect("/");
  return (
    <>
      <SessionBar viewer={viewer} />
      <h1>역할 선택</h1>
      <p className="lead">역할은 한 번만 고를 수 있습니다.</p>
      <RoleForm />
    </>
  );
}
