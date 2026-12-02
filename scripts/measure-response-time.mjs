// 2026-12-02 10:29 KST
// Measures how long the deployed app takes to answer: screen requests (with and without a login cookie) and the
// Server Actions pressed by the 2 screen tests that went over Playwright's 5-second wait on 2026-11-30
// (stage6-basic line 36: question-save → question-approve, stage6-short line 65: question-save after the start → result).
//   node --env-file=.env.local scripts/measure-response-time.mjs > <출력 파일>
// Takes about 7 minutes (waits for the contest it opens to start). Progress goes to stderr, the result to stdout. Leaves 1 contest whose title starts with
// "[시험용] 응답시간-" (6 questions, 3 attempts). Does not press ai-draft. BASE_URL names another address.
// Signs in the way tests/e2e/stage6-helpers.ts does: the session is asked from Supabase and put in as a cookie;
// no password is typed into a page. Passwords, tokens, cookies and the apikey are never printed; error texts are
// cut to their first line and scrubbed before printing.
import { chromium } from "@playwright/test";

const BASE = process.env.BASE_URL ?? "https://fin26-quiz-contest.vercel.app";
const SB_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SB_KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const ACCOUNTS = {
  A: { email: "haewoong150+setter1@gmail.com", env: "GRADING_SETTER1_PASSWORD" },
  P: { email: "haewoong150+player1@gmail.com", env: "GRADING_PLAYER1_PASSWORD" },
  Q: { email: "haewoong150+player2@gmail.com", env: "GRADING_PLAYER2_PASSWORD" },
  R: { email: "haewoong150+player3@gmail.com", env: "GRADING_PLAYER3_PASSWORD" },
};
const OLD_CONTEST = process.env.OLD_CONTEST_ID ?? "c386b699-57df-44bb-8b0b-fe475cf7b96d"; // K3 of screens-out/stage6-contests.json (ended, 2 attempts)
const N = 10;
const LIMIT = 5000; // Playwright's default expect timeout
const WAIT = 30_000; // how long this script waits, so that an answer slower than 5 s is measured, not lost

const scrub = (e) => String(e?.message ?? e).split("\n")[0]
  .replace(/(cookie|authorization|apikey)\s*[:=]\s*\S+/gi, "$1: <지움>")
  .replace(/eyJ[\w-]{10,}(\.[\w-]+)*/g, "<지움>").replace(/base64-[\w-]{10,}/g, "<지움>").replace(/sb_(secret|publishable)_[\w-]+/g, "<지움>");
const kstNow = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 19).replace("T", " ");
const kstInput = (ms) => { const d = Math.ceil(ms / 60_000) * 60_000; return { value: new Date(d + 9 * 3600e3).toISOString().slice(0, 16), ms: d }; };
const sleep = (ms) => new Promise((r) => setTimeout(r, Math.max(0, ms)));
const now = () => performance.now();
const buildSha = async () => /data-testid="build-sha"[^>]*>([^<]*)</.exec(await (await fetch(BASE + "/")).text())?.[1] ?? "읽지 못함";
const within = (promise, ms, what) => Promise.race([promise, new Promise((_, no) => setTimeout(() => no(new Error(`${what}: ${ms / 1000}초 안에 끝나지 않음`)), ms))]);

// ---- samples and the table ----
const rows = new Map(); // name → { ms: [], notes: Set }
function add(name, ms, note) {
  if (!rows.has(name)) rows.set(name, { ms: [], notes: new Set() });
  const r = rows.get(name);
  if (Number.isFinite(ms)) r.ms.push(Math.round(ms));
  if (note) r.notes.add(note);
}
function printTable() {
  console.log("\n이름 | 횟수 | 첫 회 | 최소 | 중앙값 | 최대 (ms) | 5초 초과 | 비고");
  let all = 0, over = 0;
  const slow = [];
  for (const [name, r] of rows) {
    if (!r.ms.length) { console.log(`${name} | 0 | - | - | - | - | - | ${[...r.notes].join(", ")}`); continue; }
    const s = [...r.ms].sort((a, b) => a - b);
    const median = s.length % 2 ? s[(s.length - 1) / 2] : Math.round((s[s.length / 2 - 1] + s[s.length / 2]) / 2);
    const o = r.ms.filter((x) => x > LIMIT).length;
    all += r.ms.length; over += o;
    slow.push({ name, max: s[s.length - 1] });
    console.log(`${name} | ${r.ms.length} | ${r.ms[0]} | ${s[0]} | ${median} | ${s[s.length - 1]} | ${o} | ${[...r.notes].join(", ")}`);
  }
  console.log("\n표본(ms, 잰 순서)");
  for (const [name, r] of rows) console.log(`${name}: ${r.ms.join(" ")}`);
  console.log(`\n요약: 표본 ${all}개 가운데 5초(${LIMIT}ms)를 넘긴 것 ${over}개`);
  console.log(`가장 느린 5개(최대값 기준): ${slow.sort((a, b) => b.max - a.max).slice(0, 5).map((x) => `${x.name} ${x.max}ms`).join(" / ")}`);
}
const region = (h) => { const p = (h ?? "").split("::"); return p.length >= 3 ? `엣지 ${p[0]}, 함수 ${p[p.length - 2]}` : p.length === 2 ? `엣지 ${p[0]}(함수 지역 없음)` : "x-vercel-id 없음"; };

// ---- plain HTTP requests (Node fetch, one after another on a kept-alive connection) ----
async function http(name, path, { cookie, method = "GET", headers = {}, url = BASE + path, body, n = N } = {}) {
  for (let i = 0; i < n; i++) {
    try {
      const t0 = now();
      const res = await fetch(url, { method, redirect: "manual", body, headers: { ...headers, ...(cookie ? { Cookie: cookie } : {}) } });
      const t1 = now();
      await res.arrayBuffer();
      add(`${name} (전체)`, now() - t0, `HTTP ${res.status}`);
      add(`${name} (첫 바이트)`, t1 - t0);
      if (url.startsWith(BASE)) {
        rows.get(`${name} (전체)`).notes.add(region(res.headers.get("x-vercel-id")));
        rows.get(`${name} (전체)`).notes.add(`x-vercel-cache ${res.headers.get("x-vercel-cache") ?? "없음"}`);
        rows.get(`${name} (전체)`).notes.add(`server-timing ${res.headers.get("server-timing") ?? "없음"}`);
      } else {
        const up = res.headers.get("x-envoy-upstream-service-time");
        if (up) add(`${name} (x-envoy-upstream-service-time)`, Number(up));
      }
    } catch (e) {
      add(`${name} (전체)`, NaN, `오류: ${scrub(e)}`);
    }
  }
}

// ---- sign-in (session from Supabase → cookie) ----
async function session(who) {
  const a = ACCOUNTS[who];
  const r = await fetch(`${SB_URL}/auth/v1/token?grant_type=password`, {
    method: "POST", headers: { apikey: SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ email: a.email, password: process.env[a.env] }),
  });
  const s = await r.json();
  if (!s.access_token) throw new Error(`${who} 로그인 요청 실패(HTTP ${r.status})`);
  const name = `sb-${new URL(SB_URL).hostname.split(".")[0]}-auth-token`;
  const value = `base64-${Buffer.from(JSON.stringify(s)).toString("base64url")}`;
  const parts = value.length <= 3180 ? [{ name, value }] : Array.from({ length: Math.ceil(value.length / 3180) }, (_, i) => ({ name: `${name}.${i}`, value: value.slice(i * 3180, (i + 1) * 3180) }));
  const alg = JSON.parse(Buffer.from(s.access_token.split(".")[0], "base64url").toString("utf8")).alg;
  return { parts, header: parts.map((c) => `${c.name}=${c.value}`).join("; "), alg };
}
async function contextFor(browser, s) {
  const ctx = await browser.newContext({ baseURL: BASE, timezoneId: "UTC" });
  ctx.setDefaultTimeout(WAIT);
  await ctx.addCookies(s.parts.map((c) => ({ ...c, domain: new URL(BASE).hostname, path: "/", httpOnly: false, secure: BASE.startsWith("https"), sameSite: "Lax" })));
  return ctx;
}

// ---- one Server Action pressed in the browser ----
// Measures ① click → the expected tag is on the screen ② the POST that carries the next-action header
// (request start → end of the response, and → first byte, from Playwright's request timing).
async function press(page, name, click, shown) {
  const posts = [];
  let others = 0;
  const onRequest = (rq) => {
    if (rq.method() === "POST" && "next-action" in rq.headers()) posts.push(rq);
    else if (["fetch", "xhr", "document"].includes(rq.resourceType())) others++;
  };
  page.on("request", onRequest);
  try {
    const t0 = now();
    const done = shown(); // started before the click when it waits for a response
    done.catch(() => {}); // a wait that fails while the click is still running is reported by the await below
    await within(click().then(() => done), WAIT + 5000, "누름→표지");
    add(`${name}: 누름→표지`, now() - t0);
    console.error(`${kstNow()} ${name} ${Math.round(now() - t0)}ms`);
    const rq = posts[0];
    if (!rq) { add(`${name}: POST 전체`, NaN, "next-action POST를 잡지 못함"); return; }
    const res = await within(rq.response(), WAIT, "POST 응답");
    await within(res.finished(), WAIT, "POST 응답의 끝");
    const t = rq.timing();
    add(`${name}: POST 전체`, t.responseEnd, `HTTP ${res.status()}, ${region(res.headers()["x-vercel-id"])}, 그 사이의 다른 요청 ${others}개(마지막 표본)`);
    add(`${name}: POST 첫 바이트`, t.responseStart);
  } catch (e) {
    add(`${name}: 누름→표지`, NaN, `오류: ${scrub(e)}`);
    console.error(`${kstNow()} ${name} 오류: ${scrub(e)}`);
  } finally {
    page.off("request", onRequest);
  }
}
const count = (page, tag, n) => page.waitForFunction(([t, k]) => document.querySelectorAll(`[data-testid="${t}"]`).length === k, [tag, n]);
const blocked = (page) => page.waitForFunction(() => /^막힘/.test((document.querySelector('[data-testid="result"]')?.textContent ?? "").trim()));
const sentence = (i) => `응답 시간 문장 ${i}번은 숫자 ${i + 20}을 담고 있다.`;
async function fillQuestion(page, i) {
  await page.getByTestId("question-body").fill(`${i}번 응답 시간 문장이 담은 숫자는?`);
  for (let n = 1; n <= 4; n++) await page.getByTestId(`question-choice-${n}`).fill(`${i}-${["가", "나", "다", "라"][n - 1]}`);
  await page.getByTestId("question-correct").fill("2");
  await page.getByTestId("question-criterion").fill("");
  await page.getByTestId("question-evidence").fill(sentence(i));
  await page.getByTestId("question-evidence-source").fill("응답 시간 측정");
}

async function main() {
  for (const n of ["NEXT_PUBLIC_SUPABASE_URL", "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", ...Object.values(ACCOUNTS).map((a) => a.env)]) {
    if (!process.env[n]) throw new Error(`환경 변수 ${n}이 비어 있음`);
  }
  const sha = await buildSha();
  console.log(`실행 시각(한국) ${kstNow()} | 명령 node --env-file=.env.local scripts/measure-response-time.mjs | 대상 ${BASE} | build-sha ${sha}`);
  console.log(`재는 곳: 이 스크립트를 실행한 컴퓨터(한국). 각 요청은 1개씩 차례로 보냄. 한도 ${LIMIT}ms는 Playwright의 expect 기본값`);

  // 1. no login. /favicon.ico first, so the TLS connection is open before the first request to a function.
  await fetch(BASE + "/favicon.ico").then((r) => r.arrayBuffer());
  console.log(`\n[1] 로그인 없는 요청 ${kstNow()}`);
  await http("외부인 POST /api/contests/<끝난 대회>/result (DB 요청 없음)", `/api/contests/${OLD_CONTEST}/result`, { method: "POST", headers: { Origin: new URL(BASE).origin } });
  await http("외부인 GET /", "/");
  await http("외부인 GET 대회 화면(끝난 대회)", `/contests/${OLD_CONTEST}`);
  await http("외부인 GET 순위표(끝난 대회)", `/contests/${OLD_CONTEST}/leaderboard`);
  await http("이 컴퓨터→Supabase rpc/qz_contest_status(로그인 없음)", "", { url: `${SB_URL}/rest/v1/rpc/qz_contest_status`, method: "POST", headers: { apikey: SB_KEY, "Content-Type": "application/json" }, body: JSON.stringify({ p_contest_id: OLD_CONTEST }) });

  // 2. with a login cookie
  console.log(`[2] 로그인한 요청(쿠키) ${kstNow()}`);
  const S = {};
  for (const who of Object.keys(ACCOUNTS)) S[who] = await session(who);
  console.log(`세션 토큰의 서명 방식(alg): ${[...new Set(Object.values(S).map((s) => s.alg))].join(", ")}`);
  await http("출제자 GET /", "/", { cookie: S.A.header });
  await http("출제자 GET /contests/new", "/contests/new", { cookie: S.A.header });
  await http("응시자 GET /", "/", { cookie: S.P.header });
  await http("응시자 GET 대회 화면(끝난 대회)", `/contests/${OLD_CONTEST}`, { cookie: S.P.header });
  await http("응시자 GET 내 답안(끝난 대회)", `/contests/${OLD_CONTEST}/my`, { cookie: S.P.header });

  // 3. Server Actions in a browser
  console.log(`[3] 서버 액션(브라우저) ${kstNow()}`);
  const browser = await chromium.launch();
  try {
    const ctxA = await contextFor(browser, S.A);
    const a = await ctxA.newPage();
    // 3-1 contest-save that the server refuses (start time in the past): nothing is written
    const past = kstInput(Date.now() - 24 * 3600e3);
    for (let i = 0; i < N; i++) {
      await a.goto("/contests/new");
      await a.getByTestId("contest-title").fill("[시험용] 응답시간-거절");
      await a.getByTestId("contest-starts").fill(past.value);
      await a.getByTestId("contest-ends").fill(kstInput(past.ms + 3600e3).value);
      await press(a, "contest-save(과거의 시작 시각, 거절)", () => a.getByTestId("contest-save").click(), () => blocked(a));
    }
    const refused = ((await a.getByTestId("result").textContent()) ?? "").trim();
    console.log(`contest-save 거절의 result: 「${refused}」`);

    // 3-2 the one contest this script opens
    const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 16).replace(/[-:T]/g, "");
    const title = `[시험용] 응답시간-${stamp}`;
    const start = kstInput(Date.now() + 150_000);
    await a.goto("/contests/new");
    await a.getByTestId("contest-title").fill(title);
    await a.getByTestId("contest-starts").fill(start.value);
    await a.getByTestId("contest-ends").fill(kstInput(start.ms + 10 * 60_000).value);
    await a.getByTestId("source-text").fill([1, 2, 3, 4, 5, 6, 7].map(sentence).join("\n"));
    await press(a, "contest-save(대회 개최)", () => a.getByTestId("contest-save").click(), () => a.getByTestId("question-save").waitFor());
    const contestPath = new URL(a.url()).pathname;
    if (!/^\/contests\/[0-9a-f-]{36}$/.test(contestPath)) throw new Error("대회가 열리지 않았음");
    console.log(`원격 DB에 쓴 대회: ${title} (${contestPath.split("/").pop()}), 시작 ${start.value}(한국 시각), 길이 10분`);

    // 3-3 question-save 6 times and question-approve 5 times (the wait of stage6-basic line 36)
    for (let i = 1; i <= 6; i++) {
      await fillQuestion(a, i);
      await press(a, "question-save(시작 전, 저장됨)", () => a.getByTestId("question-save").click(), () => count(a, "question-approve", i));
    }
    for (let i = 1; i <= 5; i++) {
      await press(a, "question-approve(승인됨)", () => a.getByTestId("question-approve").first().click(), () => count(a, "question-approve", 6 - i));
    }
    console.log(`문항 6개를 저장하고 5개를 승인함: question-approve ${await a.getByTestId("question-approve").count()}개`);
    await http("출제자 GET 대회 화면(자기 대회, 문항 6개)", contestPath, { cookie: S.A.header });

    // 3-4 tabs opened before the start, pressed after it (the wait of stage6-short line 65): the DB refuses, nothing is written
    const stale = [];
    for (let i = 0; i < N; i++) {
      const p = await ctxA.newPage();
      await p.goto(contestPath);
      await fillQuestion(p, 7);
      stale.push(p);
    }
    if (Date.now() > start.ms - 5000) throw new Error("준비가 시작 시각까지 끝나지 않았음");
    console.log(`시작 시각을 기다림 ${kstNow()}`);
    await sleep(start.ms + 3000 - Date.now());
    console.log(`시작 뒤의 build-sha ${await buildSha()}(탭을 연 뒤에 배포가 바뀌면 그 탭의 서버 액션은 옛 판의 것임) ${kstNow()}`);
    for (const p of stale) {
      await press(p, "question-save(시작 뒤, 막힘)", () => p.getByTestId("question-save").click(), () => blocked(p));
    }
    console.log(`시작 뒤 question-save의 result: 「${((await stale[N - 1].getByTestId("result").textContent()) ?? "").trim()}」`);
    for (const p of stale) await p.close();

    // 3-5 three players: start-attempt, 5 picks, submit-answers
    for (const who of ["P", "Q", "R"]) {
      const ctx = await contextFor(browser, S[who]);
      const p = await ctx.newPage();
      await p.goto(contestPath);
      await p.getByTestId("start-attempt").waitFor();
      await press(p, "start-attempt(응시 시작)", () => p.getByTestId("start-attempt").click(), () => count(p, "attempt-question", 5));
      for (const q of await p.getByTestId("attempt-question").all()) {
        await press(p, "answer-choice(답 고르기)", () => q.getByTestId("answer-choice").first().click(),
          () => p.waitForResponse((res) => res.request().method() === "POST" && "next-action" in res.request().headers()).then((res) => res.finished()));
      }
      if (who === "R") await http("응시자 GET 응시 화면(응시 중)", `${contestPath}/attempt`, { cookie: S.R.header });
      await press(p, "submit-answers(제출)", () => p.getByTestId("submit-answers").click(), () => p.getByTestId("my-answers-link").waitFor());
      console.log(`${who}의 제출 result: 「${((await p.getByTestId("result").first().textContent()) ?? "").trim()}」`);
      await ctx.close();
    }
    await ctxA.close();
  } finally {
    await browser.close();
  }
}

process.on("unhandledRejection", (e) => { console.log(`오류: ${scrub(e)}`); });
for (const sig of ["SIGINT", "SIGTERM"]) process.on(sig, () => { console.log(`멈춤: ${sig}`); printTable(); process.exit(1); }); // keeps the samples when the run is stopped
try {
  await main();
} catch (e) {
  console.log(`멈춤: ${scrub(e)}`);
  process.exitCode = 1;
}
printTable();
console.log(`끝난 시각(한국) ${kstNow()} | 끝날 때의 build-sha ${await buildSha().catch(() => "읽지 못함")}`);
process.exit(process.exitCode ?? 0);
