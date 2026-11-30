// POST /api/contests/[id]/result: clears the one-time result cookie after the contest screen has shown it
// (review log F-30, F-31). A route handler is used, not a Server Action, because a Server Action that changes
// cookies makes Next.js redraw the page, which would erase the message right after it appeared.
import { NextResponse, type NextRequest } from "next/server";
import { clearedFlashCookie } from "@/lib/flash";

export const dynamic = "force-dynamic";

const UUID = /^[0-9a-f-]{36}$/i;

export async function POST(request: NextRequest, ctx: RouteContext<"/api/contests/[id]/result">) {
  const origin = request.headers.get("origin");
  if (!origin || origin !== request.nextUrl.origin) {
    return NextResponse.json({ result: "막힘: 허용하지 않는 요청임" }, { status: 403 });
  }
  const { id } = await ctx.params;
  if (!UUID.test(id)) return NextResponse.json({ result: "막힘: 대회가 없음" }, { status: 404 });
  const res = new NextResponse(null, { status: 204, headers: { "Cache-Control": "private, no-store" } });
  const c = clearedFlashCookie(id);
  res.cookies.set(c.name, c.value, c.options);
  return res;
}
