// Contest screen. P-05: header only (title and times). Setter and player parts come in P-06, P-07.
import Link from "next/link";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { contestState, type ContestRow } from "@/lib/contests";
import { formatKst } from "@/lib/time";

export const dynamic = "force-dynamic";

export default async function ContestPage({ params }: PageProps<"/contests/[id]">) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/i.test(id)) notFound();
  const supabase = await createClient();
  const { data } = await supabase
    .from("qz_contests")
    .select("id, title, starts_at, ends_at")
    .eq("id", id)
    .maybeSingle();
  if (!data) notFound();
  const c = data as ContestRow;
  return (
    <>
      <p>
        <Link href="/">대회 목록</Link>
      </p>
      <h1>{c.title}</h1>
      <p>
        {contestState(c)} · 시작 {formatKst(c.starts_at)} · 종료 {formatKst(c.ends_at)}(한국 시각)
      </p>
    </>
  );
}
