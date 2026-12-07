// Contest screen: header for everyone; setter panel for the contest's own setter (P-06).
// Player parts come in P-07.
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { contestState, hasStarted, msUntilBounds, type ContestRow } from "@/lib/contests";
import { formatKst } from "@/lib/time";
import { getViewer } from "@/lib/viewer";
import { readFlash } from "@/lib/flash";
import { SessionBar } from "@/components/SessionBar";
import { ResultMessage } from "./ResultMessage";
import { SetterPanel, type SetterData } from "./SetterPanel";
import { PlayerPanel, type ContestStatus } from "./PlayerPanel";
import { RefreshAtBoundary } from "./RefreshAtBoundary";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "대회" };

export default async function ContestPage({ params, searchParams }: PageProps<"/contests/[id]">) {
  const { id } = await params;
  const sp = await searchParams;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const viewer = await getViewer();
  const supabase = await createClient();
  const columns = viewer.userId ? "id, title, starts_at, ends_at, setter_id" : "id, title, starts_at, ends_at";
  const { data } = await supabase.from("qz_contests").select(columns).eq("id", id).maybeSingle();
  if (!data) notFound();
  const c = data as unknown as ContestRow & { setter_id?: string };
  const isOwner = Boolean(viewer.userId && c.setter_id === viewer.userId);
  const started = hasStarted(c);

  let setterData: SetterData | null = null;
  if (isOwner) {
    const { data: view } = await supabase.rpc("qz_setter_view", { p_contest_id: id });
    setterData = (view as SetterData | null) ?? null;
  }
  const { data: statusData } = await supabase.rpc("qz_contest_status", { p_contest_id: id });
  const status = statusData as ContestStatus | null;

  const editId = typeof sp.edit === "string" ? sp.edit : "";
  const edit = setterData?.questions.find((q) => q.id === editId && !q.approved) ?? null;
  const r = await readFlash();

  return (
    <>
      <p className="breadcrumb">
        <Link href="/">대회 목록</Link>
      </p>
      <SessionBar viewer={viewer} />
      <h1>{c.title}</h1>
      <p className="lead">
        {contestState(c)} · 시작 {formatKst(c.starts_at)} · 종료 {formatKst(c.ends_at)}(한국 시각)
      </p>
      <ResultMessage contestId={id} message={r} />
      {isOwner && setterData && <SetterPanel contestId={id} started={started} data={setterData} edit={edit} focusManual={r.startsWith("실패:")} />}
      {!isOwner && status && <PlayerPanel contestId={id} status={status} signedIn={Boolean(viewer.profile)} />}
      {!isOwner && <RefreshAtBoundary {...msUntilBounds(c)} />}
      {isOwner && (
        <p className="actions">
          <a data-testid="leaderboard-link" href={`/contests/${id}/leaderboard`}>순위표</a>
        </p>
      )}
    </>
  );
}
