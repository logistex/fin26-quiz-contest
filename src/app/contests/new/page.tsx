// Contest creation (PRD R-07, R-11, R-12, R-59). Setters only; the DB function decides.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/viewer";
import { SessionBar } from "@/components/SessionBar";
import { NewContestForm } from "./NewContestForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "새 대회 열기" };

export default async function NewContestPage() {
  const viewer = await getViewer();
  if (viewer.profile?.role !== "setter") redirect("/");
  return (
    <>
      <p className="breadcrumb">
        <Link href="/">대회 목록</Link>
      </p>
      <SessionBar viewer={viewer} />
      <h1>새 대회 열기</h1>
      <NewContestForm />
    </>
  );
}
