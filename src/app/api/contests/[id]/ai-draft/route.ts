// POST /api/contests/[id]/ai-draft (PRD R-39, R-41, R-47; DESIGN 3.5, 6.3; security review S-3, S-15).
// Order: Origin and login → save changed source → qz_ai_precheck (owner, before start, 10 s, 20/day)
// → OpenRouter → qz_save_question(origin='ai'). OpenRouter is never called before the precheck passes.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toBlockedMessage } from "@/lib/errors";
import { failureReason, probeModels, requestDraft } from "@/lib/ai/draft";
import { clearedFlashCookie, flashCookie } from "@/lib/flash";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

function json(result: string, status: number, contestId?: string) {
  const res = NextResponse.json({ result }, { status, headers: { "Cache-Control": "private, no-store" } });
  if (contestId) {
    const c = result ? flashCookie(contestId, result) : clearedFlashCookie(contestId);
    res.cookies.set(c.name, c.value, c.options);
  }
  return res;
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/contests/[id]/ai-draft">) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) return json("막힘: 허용하지 않는 요청임", 403);
  const { id } = await ctx.params;
  if (!UUID.test(id)) return json("막힘: 대회가 없음", 404);

  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return json("막힘: 로그인이 필요함", 401, id);

  let source = "";
  try {
    const body = await request.json();
    source = typeof body?.source === "string" ? body.source : "";
  } catch {
    source = "";
  }
  if (source.trim() !== "") {
    const { data: view, error: viewError } = await supabase.rpc("qz_setter_view", { p_contest_id: id });
    if (viewError) return json(toBlockedMessage(viewError), 403, id);
    if (((view as { source: string | null }).source ?? "") !== source) {
      const { error: saveError } = await supabase.rpc("qz_save_source", { p_contest_id: id, p_body: source });
      if (saveError) return json(toBlockedMessage(saveError), 403, id);
    }
  }

  const { data: stored, error: preError } = await supabase.rpc("qz_ai_precheck", { p_contest_id: id });
  if (preError) return json(toBlockedMessage(preError), 403, id);

  // TEMPORARY (cause study 1, reverted after one run): one diagnostic call per model, errors swallowed.
  await probeModels(String(stored)).catch(() => undefined);

  let draft;
  try {
    draft = await requestDraft(String(stored));
  } catch (e) {
    console.error("ai draft:", e instanceof Error ? e.message : e);
    return json(`실패: ${failureReason(e)}. 아래 칸에 손으로 문항을 넣을 수 있습니다`, 502, id);
  }

  const { error: saveQuestionError } = await supabase.rpc("qz_save_question", {
    p_contest_id: id,
    p_question_id: null,
    p_body: draft.body.slice(0, 1000),
    p_choices: draft.choices.map((c) => c.slice(0, 200)),
    p_correct: draft.correct,
    p_criterion: draft.criterion.slice(0, 1000),
    p_evidence: draft.evidence.slice(0, 1000),
    p_evidence_source: draft.evidence_source.slice(0, 1000),
    p_origin: "ai",
  });
  if (saveQuestionError) {
    return json(`실패: AI 초안을 저장하지 못함(${toBlockedMessage(saveQuestionError).replace(/^막힘: /, "")}). 아래 칸에 손으로 문항을 넣을 수 있습니다`, 422);
  }
  return json("", 200, id);
}
