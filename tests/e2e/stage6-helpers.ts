// 2026-11-30 18:55 KST
// Shared helpers for the stage 6 screen tests (tests/e2e/stage6-*.spec.ts).
// Every check prints one line, "T-xx | 기대: … | 실제: … | 통과/실패", and is a soft assertion, so one failed check
// does not hide the checks after it. Passwords are read from .env.local by playwright.config.ts and never printed.
import fs from "node:fs";
import { expect, type BrowserContext, type Page } from "@playwright/test";

export const NOTICE = ["login-email", "login-password", "login-submit", "login-github", "logout", "contest-title", "contest-starts",
  "contest-ends", "contest-save", "contest-new", "question-body", "question-choice-1", "question-choice-2", "question-choice-3",
  "question-choice-4", "question-correct", "question-save", "source-text", "source-save", "ai-draft", "question-criterion",
  "question-evidence", "question-evidence-source", "question-approve", "contest-link", "start-attempt", "attempt-question",
  "answer-choice", "leave-count", "submit-answers", "result", "my-answers", "my-score", "my-answer-row", "my-choice",
  "correct-choice", "my-answers-link", "leaderboard-row", "rank", "name", "score", "elapsed", "leaderboard-link", "build-sha",
  "submitter"];

export const ACCOUNTS = {
  A: { email: "haewoong150+setter1@gmail.com", env: "GRADING_SETTER1_PASSWORD", name: "출제자1", role: "출제자" },
  B: { email: "haewoong150+setter2@gmail.com", env: "GRADING_SETTER2_PASSWORD", name: "출제자2", role: "출제자" },
  P: { email: "haewoong150+player1@gmail.com", env: "GRADING_PLAYER1_PASSWORD", name: "응시자1", role: "응시자" },
  Q: { email: "haewoong150+player2@gmail.com", env: "GRADING_PLAYER2_PASSWORD", name: "응시자2", role: "응시자" },
  R: { email: "haewoong150+player3@gmail.com", env: "GRADING_PLAYER3_PASSWORD", name: "응시자3", role: "응시자" },
  N1: { email: "qz-test-n1@example.com", env: "TEST_N1_PASSWORD", name: "", role: "" },
  N2: { email: "qz-test-n2@example.com", env: "TEST_N2_PASSWORD", name: "", role: "" },
} as const;
export type Who = keyof typeof ACCOUNTS;

export const isLocal = (url: string | undefined) => /localhost|127\.0\.0\.1/.test(url ?? "");

// One line per check. `ok` decides 통과/실패; the test goes on either way.
export function rec(id: string, expected: string, actual: string, ok: boolean) {
  console.log(`${id} | 기대: ${expected} | 실제: ${actual} | ${ok ? "통과" : "실패"}`);
  expect.soft(ok, `${id} ${expected} (실제: ${actual})`).toBe(true);
}
export function skipLine(id: string, expected: string, why: string) {
  console.log(`${id} | 기대: ${expected} | 실제: ${why} | 건너뜀`);
}

// Signs in. On a local address the login form is filled in. On any other address (the deployed app) no password is
// typed into the page: the session is asked from Supabase directly and put into the browser as the cookie that
// @supabase/ssr reads (name sb-<project ref>-auth-token, value "base64-" + base64url of the session JSON, split into
// .0, .1, … when longer than 3180 characters). The password, the token and the cookie are never printed.
// LOGIN_BY_COOKIE=1 forces the cookie way on a local address too (to try it out).
export async function login(page: Page, who: Who) {
  const a = ACCOUNTS[who];
  const pw = process.env[a.env];
  if (!pw) throw new Error(`${a.env}이 비어 있음(.env.local을 확인함)`);
  const base = process.env.BASE_URL ?? "http://localhost:3000";
  if (isLocal(base) && process.env.LOGIN_BY_COOKIE !== "1") {
    await page.goto("/");
    await page.getByTestId("login-email").fill(a.email);
    await page.getByTestId("login-password").fill(pw);
    await page.getByTestId("login-submit").click();
  } else {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
    if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL이나 공개 키가 비어 있음");
    const r = await fetch(`${url}/auth/v1/token?grant_type=password`, {
      method: "POST", headers: { apikey: key, "Content-Type": "application/json" }, body: JSON.stringify({ email: a.email, password: pw }),
    });
    const session = (await r.json()) as { access_token?: string };
    if (!session.access_token) throw new Error(`${who} 로그인 요청 실패(HTTP ${r.status})`);
    const name = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
    const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
    const parts = value.length <= 3180 ? [{ name, value }] : Array.from({ length: Math.ceil(value.length / 3180) }, (_, i) => ({ name: `${name}.${i}`, value: value.slice(i * 3180, (i + 1) * 3180) }));
    await page.context().addCookies(parts.map((c) => ({ ...c, domain: new URL(base).hostname, path: "/", httpOnly: false, secure: base.startsWith("https"), sameSite: "Lax" as const })));
    await page.goto("/");
  }
  await expect(page.getByTestId("login-email")).toHaveCount(0); // the login form is gone before anything else is checked
}

export async function tagsOn(page: Page): Promise<string[]> {
  return page.evaluate(() => [...new Set([...document.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid") as string))]);
}
// The notice's 2.6.11 check: ① every tag in `mustHave` is on the screen ② no tag outside the notice's list.
// Waits for the first tag in `mustHave` so the check runs on the screen it is meant for.
export async function tagCheck(page: Page, id: string, screen: string, mustHave: string[]) {
  await expect(page.getByTestId(mustHave[0]).first()).toBeAttached();
  const here = await tagsOn(page);
  const missing = mustHave.filter((t) => !here.includes(t));
  const unknown = here.filter((t) => !NOTICE.includes(t));
  rec(id, `${screen}: ① 설계 8.6절의 표지 ${mustHave.length}개가 모두 있음`, missing.length ? `없는 표지: ${missing.join(", ")}` : `${mustHave.length}개 모두 있음`, missing.length === 0);
  rec(id, `${screen}: ② 공고에 없는 표지 0개`, unknown.length ? unknown.join(", ") : "0개", unknown.length === 0);
}
// build-sha and submitter at the bottom of the screen (T-120). On localhost the sha is "local".
export async function footerCheck(page: Page, screen: string) {
  const sha = (await page.getByTestId("build-sha").textContent()) ?? "";
  const who = (await page.getByTestId("submitter").textContent()) ?? "";
  const want = process.env.EXPECT_SHA;
  const shaOk = isLocal(page.url()) ? sha === "local" || /^[0-9a-f]{7}$/.test(sha) : want ? sha === want.slice(0, 7) : /^[0-9a-f]{7}$/.test(sha);
  rec("T-120", `${screen}: build-sha가 커밋 번호 7자리${want ? `(${want.slice(0, 7)})` : ""}, submitter가 「9999 신해웅」`, `build-sha ${sha}, submitter ${who}`, shaOk && who === "9999 신해웅");
}

// datetime-local value in Korean time for the minute at or after `ms`.
export function kstInput(ms: number): { value: string; ms: number } {
  const d = new Date(Math.ceil(ms / 60_000) * 60_000);
  return { value: new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 16), ms: d.getTime() };
}
export const waitUntil = (page: Page, ms: number) => page.waitForTimeout(Math.max(0, ms - Date.now()));

export type Stage6 = {
  stamp: string;
  K1: Contest; K2: Contest; K3: Contest; K4: Contest; K5: Contest; K6: Contest; K7: Contest; K8: Contest;
  T89?: string;
  attempts: Record<string, string>;
};
type Contest = { id: string; title: string; approved: string[]; drafts: string[] };
// Contest ids written by scripts/check-rules-2.mjs. null when that script has not been run.
// STAGE6_JSON names another file (or a path that does not exist, to run without the script's contests).
export function stage6(): Stage6 | null {
  try {
    return JSON.parse(fs.readFileSync(process.env.STAGE6_JSON ?? "screens-out/stage6-contests.json", "utf8")) as Stage6;
  } catch {
    return null;
  }
}

// The signed-in user's access token, read from the Supabase session cookie of this browser context.
// Used to send the same direct request a user could send from the browser console (T-47) and to read
// qz_get_attempt for T-32. The value stays in memory and is never printed.
export async function accessToken(context: BrowserContext): Promise<string> {
  const parts = (await context.cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  let raw = decodeURIComponent(parts.map((c) => c.value).join(""));
  if (raw.startsWith("base64-")) raw = Buffer.from(raw.slice(7), "base64url").toString("utf8");
  const token = (JSON.parse(raw) as { access_token?: string }).access_token;
  if (!token) throw new Error("세션 쿠키에서 토큰을 찾지 못함");
  return token;
}
export async function rpc(fn: string, args: object, token: string | null): Promise<{ status: number; body: unknown }> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) throw new Error("NEXT_PUBLIC_SUPABASE_URL이나 공개 키가 비어 있음");
  const r = await fetch(`${url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: { apikey: key, "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(args),
  });
  const text = await r.text();
  let body: unknown = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: r.status, body };
}

// Runs a click that sends a Server Action and waits until its answer has been drawn, so that `result` is read
// after this action and not left over from the one before (the earlier screen tests failed 3 times on this).
// Returns true when the action answered with a redirect to another screen (then the new address is awaited).
export async function act(page: Page, click: () => Promise<void>): Promise<boolean> {
  const from = page.url();
  const answered = page.waitForResponse((res) => res.request().method() === "POST" && "next-action" in res.request().headers());
  await click();
  const res = await answered;
  const to = res.headers()["x-action-redirect"]?.split(";")[0];
  const moved = Boolean(to) && new URL(to as string, from).pathname !== new URL(from).pathname;
  if (moved) await page.waitForURL((u) => u.pathname === new URL(to as string, from).pathname);
  await page.waitForLoadState("networkidle");
  return moved;
}

// Picks, in every question of the attempt screen, the choice whose text matches `want`, and waits until each pick
// has been saved. A choice that is already picked is left alone (clicking it again sends nothing to wait for).
export async function pickEverywhere(page: Page, want: RegExp) {
  for (const question of await page.getByTestId("attempt-question").all()) {
    const choice = question.getByTestId("answer-choice").filter({ hasText: want });
    if (await choice.locator('input[type="radio"]').isChecked()) continue;
    const saved = page.waitForResponse((res) => res.request().method() === "POST" && res.url().includes("/attempt"));
    await choice.click();
    await saved;
  }
}

// Wraps a request that carries a login cookie. When such a request fails, Playwright's error text lists the request
// headers, cookie included (review log F-36). Only the first line of the error is kept, with any header value removed.
export async function quiet<T>(sending: Promise<T>): Promise<T> {
  try {
    return await sending;
  } catch (e) {
    const first = String((e as Error).message ?? e).split("\n")[0];
    throw new Error(first.replace(/(cookie|authorization|apikey)\s*[:=]\s*\S+/gi, "$1: <지움>").replace(/eyJ[\w-]{10,}(\.[\w-]+)*/g, "<지움>").replace(/base64-[\w-]{10,}/g, "<지움>"));
  }
}

