// POST /api/attempts/[id]/leave: records one "left the attempt screen" (PRD R-25, DESIGN 6.4).
// Origin must be this app (security review S-15); the DB function checks owner, not submitted, 1 s dedupe.
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { toBlockedMessage } from "@/lib/errors";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

function json(body: object, status: number) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

export async function POST(request: NextRequest, ctx: RouteContext<"/api/attempts/[id]/leave">) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) return json({ result: "막힘: 허용하지 않는 요청임" }, 403);
  const { id } = await ctx.params;
  if (!UUID.test(id)) return json({ result: "막힘: 응시가 없음" }, 404);
  const supabase = await createClient();
  const { data: claims } = await supabase.auth.getClaims();
  if (!claims?.claims?.sub) return json({ result: "막힘: 로그인이 필요함" }, 401);
  const { data, error } = await supabase.rpc("qz_record_leave", { p_attempt_id: id });
  if (error) return json({ result: toBlockedMessage(error) }, 403);
  return json({ leave_count: data as number }, 200);
}
