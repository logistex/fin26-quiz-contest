// Attempt screen for the attempt's owner (PRD R-18). Without an attempt, back to the contest screen.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { getViewer } from "@/lib/viewer";
import { SessionBar } from "@/components/SessionBar";
import { AttemptForm, type AttemptData } from "./AttemptForm";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "응시" };

export default async function AttemptPage({ params }: PageProps<"/contests/[id]/attempt">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const viewer = await getViewer();
  if (!viewer.profile) redirect("/");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("qz_get_attempt", { p_contest_id: id });
  if (error || !data) redirect(`/contests/${id}`);
  const { data: contest } = await supabase.from("qz_contests").select("title").eq("id", id).maybeSingle();
  return (
    <>
      <p className="breadcrumb">
        <Link href="/">대회 목록</Link> · <Link href={`/contests/${id}`}>대회로 돌아가기</Link>
      </p>
      <SessionBar viewer={viewer} />
      <h1>{(contest as { title: string } | null)?.title ?? "응시"}</h1>
      <AttemptForm contestId={id} data={data as AttemptData} />
    </>
  );
}
