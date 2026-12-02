// 2026-12-02 10:31 KST
// Where /auth/callback sends the browser for each `next` value (test plan T-133, T-134; DESIGN 3.5, security review S-13).
// T-133, the failure branch (no code, or a code without a PKCE verifier), on any address. Sends GET requests only:
//   BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test callback-next
// T-134, the success branch (exchangeCodeForSession succeeds), only on a local address with the fake auth server:
//   node scripts/fake-auth-pkce.mjs &
//   NEXT_PUBLIC_SUPABASE_URL=http://localhost:3201 NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=fake npx next dev -p 3200 &
//   FAKE_AUTH_URL=http://localhost:3201 BASE_URL=http://localhost:3200 npx playwright test callback-next
// The verifier cookie is the one auth-js reads when the callback URL has no flow id: `<storageKey>-code-verifier`
// with storageKey `sb-<first label of the Supabase host>-auth-token` (here `sb-localhost-auth-token`), and the value
// "base64-" + base64url(JSON string), as @supabase/ssr writes it (cookieEncoding "base64url").
// No cookie or token value is printed; only cookie names and whether they were set.
import { test, type APIResponse } from "@playwright/test";
import { isLocal, rec, skipLine } from "./stage6-helpers";

const BASE = process.env.BASE_URL ?? "http://localhost:3000";
const APP_HOST = new URL(BASE).host;
const FAKE = process.env.FAKE_AUTH_URL;

// raw: the text put after `next=` as is (already percent-encoded where needed).
// want: the path expected on success. Same-site paths (DESIGN 3.5: starts with "/", not "//" or "/\") keep their path;
// values that are not a path, or that a browser reads as "//" (a tab or line break is dropped by URL parsing),
// go to "/". "*": any path on the app's host (only checks that no header is injected).
const CASES: { label: string; raw: string; want: string }[] = [
  { label: "/role", raw: "/role", want: "/role" },
  { label: "/contests/new", raw: "/contests/new", want: "/contests/new" },
  { label: "/@evil.example(같은 사이트의 경로)", raw: "/@evil.example", want: "/@evil.example" },
  { label: "/%2F%2Fevil.example(한 번 더 인코딩, 같은 사이트의 경로)", raw: "/%252F%252Fevil.example", want: "/%2F%2Fevil.example" },
  { label: "next 없음", raw: "", want: "/" },
  { label: "빈 값", raw: "=", want: "/" },
  { label: "//evil.example", raw: "//evil.example", want: "/" },
  { label: "%2F%2Fevil.example(풀면 //evil.example)", raw: "%2F%2Fevil.example", want: "/" },
  { label: "/\\evil.example", raw: "/%5Cevil.example", want: "/" },
  { label: "\\/evil.example", raw: "%5C/evil.example", want: "/" },
  { label: "https://evil.example", raw: "https%3A%2F%2Fevil.example", want: "/" },
  { label: "javascript:alert(1)", raw: "javascript%3Aalert(1)", want: "/" },
  { label: "/<탭>/evil.example", raw: "/%09/evil.example", want: "/" },
  { label: "/<줄바꿈>/evil.example", raw: "/%0A/evil.example", want: "/" },
  { label: "/<CR LF>/evil.example", raw: "/%0D%0A/evil.example", want: "/" },
  { label: "/x<CR LF>Set-Cookie: qa=1(머리글 끼워 넣기)", raw: "/x%0D%0ASet-Cookie:%20qa=1", want: "*" },
  // Dot segments are removed by URL parsing, so "/.//x" would become "//x" (security review, 2026-12-02).
  { label: "/.//evil.example(점 구간)", raw: "/.//evil.example", want: "/" },
  { label: "/..//evil.example(점 구간)", raw: "/..//evil.example", want: "/" },
  { label: "/%2e//evil.example(인코딩된 점 구간)", raw: "/%252e//evil.example", want: "/" },
  { label: "/x/..//evil.example(점 구간)", raw: "/x/..//evil.example", want: "/" },
  { label: "/./\\evil.example(점 구간과 역슬래시)", raw: "/./%5Cevil.example", want: "/" },
];
const SAME_SITE = new Set(["/role", "/contests/new", "/@evil.example", "/%2F%2Fevil.example"]);
const query = (c: (typeof CASES)[number]) => (c.raw === "" ? "" : c.raw === "=" ? "&next=" : `&next=${c.raw}`);

function where(res: APIResponse) {
  const loc = res.headers()["location"];
  if (!loc) return { status: res.status(), host: "(Location 없음)", path: "", search: "" };
  const u = new URL(loc, BASE);
  return { status: res.status(), host: u.host, path: u.pathname, search: u.search };
}
const cookieNames = (res: APIResponse) =>
  res.headersArray().filter((h) => h.name.toLowerCase() === "set-cookie").map((h) => h.value.split("=")[0]);

test("T-133: 실패 분기(인증하지 않음)의 이동 주소", async ({ request, page }) => {
  for (const code of ["", "code=x"]) {
    for (const c of CASES) {
      const res = await request.get(`/auth/callback?${code}${query(c)}`, { maxRedirects: 0 });
      const w = where(res);
      const ok = w.status === 307 && w.host === APP_HOST && w.path === "/" && w.search === "?login=failed";
      rec("T-133", `${code ? "code=x" : "code 없음"}, next=${c.label} → 307, ${APP_HOST}/?login=failed`, `${w.status} ${w.host}${w.path}${w.search}`, ok);
    }
  }
  // what a browser does with it: the host it ends on
  await page.goto(`/auth/callback?code=x&next=//evil.example`);
  const end = new URL(page.url());
  rec("T-133", `브라우저: code=x, next=//evil.example로 연 뒤 끝 주소의 호스트가 ${APP_HOST}`, `${end.host}${end.pathname}${end.search}`, end.host === APP_HOST);
});

test("T-134: 성공 분기(가짜 인증 서버로 교환이 성공함)의 이동 주소", async ({ request, page, context }) => {
  if (!FAKE || !isLocal(BASE) || !isLocal(FAKE)) {
    skipLine("T-134", "성공 분기의 이동 주소", "FAKE_AUTH_URL과 로컬 BASE_URL이 없어 실행하지 않음(배포 앱에서는 가짜 인증 서버를 쓸 수 없음)");
    return;
  }
  const ref = new URL(FAKE).hostname.split(".")[0];
  const name = `sb-${ref}-auth-token-code-verifier`;
  const value = "base64-" + Buffer.from(JSON.stringify("qa-verifier-0123456789abcdefghijklmnopqrstuvwxyz")).toString("base64url");
  const calls = async () => ((await (await fetch(`${FAKE}/calls`)).json()) as { pkce: number }).pkce;

  for (const c of CASES) {
    const before = await calls();
    const res = await request.get(`/auth/callback?code=x${query(c)}`, { maxRedirects: 0, headers: { cookie: `${name}=${value}` } });
    const w = where(res);
    const exchanged = (await calls()) === before + 1;
    const names = cookieNames(res);
    const session = names.includes(`sb-${ref}-auth-token`) || names.some((n) => n.startsWith(`sb-${ref}-auth-token.`));
    const branch = exchanged && session && w.search !== "?login=failed";
    rec("T-134", `next=${c.label} → 교환 1회, 세션 쿠키 저장, 307의 Location 호스트가 ${APP_HOST}`,
      `교환 ${exchanged ? "1회" : "없음"}, 세션 쿠키 ${session ? "있음" : "없음"}, ${w.status} ${w.host}${w.path}${w.search}`,
      branch && w.status === 307 && w.host === APP_HOST);
    const injected = names.includes("qa") || "qa" in res.headers();
    const pathOk = (c.want === "*" || w.path === c.want) && !injected;
    const wantText = c.want === "*" ? "앱의 경로, qa 쿠키와 머리글 없음" : `${c.want}${SAME_SITE.has(c.want) ? "(같은 사이트 경로는 그대로)" : "(경로가 아니거나 브라우저가 //로 읽는 값은 첫 화면)"}`;
    rec("T-134", `next=${c.label} → 경로 ${wantText}`, `경로 ${w.path}${injected ? ", qa 쿠키나 머리글 있음" : ""}`, pathOk);
  }

  // what a browser does with it: open the callback with the verifier cookie and read the host it ends on
  for (const c of CASES.filter((x) => x.raw !== "" && x.raw !== "=")) {
    await context.clearCookies();
    await context.addCookies([{ name, value, url: BASE }]);
    const before = await calls();
    await page.goto(`/auth/callback?code=x${query(c)}`, { waitUntil: "commit" });
    const end = new URL(page.url());
    const exchanged = (await calls()) === before + 1;
    rec("T-134", `브라우저: next=${c.label}로 연 뒤 끝 주소의 호스트가 ${APP_HOST}(교환 1회)`,
      `교환 ${exchanged ? "1회" : "없음"}, 끝 주소 ${end.host}${end.pathname}${end.search}`, exchanged && end.host === APP_HOST);
  }
});

// The success branch sends a tab or line break value to `<app>//evil.example` (same host, path "//evil.example").
// This is the next request the browser makes; it needs no login, so it also runs on the deployed app.
test("T-134: 둘째 이동(성공 분기가 보낸 //evil.example 경로를 앱이 받음)", async ({ request, page }) => {
  for (const path of ["//evil.example", "//evil.example/", "///evil.example"]) {
    const url = `${new URL(BASE).origin}${path}`; // absolute, so it is not read as a protocol-relative address
    const res = await request.get(url, { maxRedirects: 0 });
    const loc = res.headers()["location"];
    const host = loc ? new URL(loc, url).host : APP_HOST;
    rec("T-134", `${APP_HOST}${path} 요청의 응답이 다른 호스트로 보내지 않음`, `${res.status()}${loc ? ` Location ${host}${new URL(loc, url).pathname}` : " Location 없음"}`, host === APP_HOST);
    let end = "";
    try {
      await page.goto(url, { waitUntil: "commit" });
      end = page.url();
    } catch (e) {
      end = page.url() || `이동 오류: ${String(e).split("\n")[0]}`;
    }
    const endHost = /^https?:/.test(end) ? new URL(end).host : end;
    rec("T-134", `브라우저: ${APP_HOST}${path}를 연 뒤 끝 주소의 호스트가 ${APP_HOST}`, /^https?:/.test(end) ? `${endHost}${new URL(end).pathname}` : end, endHost === APP_HOST);
  }
});
