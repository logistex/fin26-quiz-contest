// Role selection after the first login (PRD R-03, R-04). Only for signed-in users without a profile.
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { RoleForm } from "./RoleForm";

export const dynamic = "force-dynamic";

export default async function RolePage() {
  const viewer = await getViewer();
  if (!viewer.userId) redirect("/");
  if (viewer.profile) redirect("/");
  return (
    <>
      <h1>역할 선택</h1>
      <RoleForm />
    </>
  );
}
