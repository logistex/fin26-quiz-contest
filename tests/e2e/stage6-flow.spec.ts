// 2026-11-30 19:10 KST
// Stage 6, the screens that need a login, on the contests made by scripts/check-rules-2.mjs (run that script first:
// it writes screens-out/stage6-contests.json). Run within 2 hours of the script and only once per script run,
// because players Q and R start their one attempt on contest K2 here.
//   BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test stage6-flow --workers=1
// Takes about 9 minutes (one test waits 5 minutes 5 seconds for a late hand-in).
// Leaves 3 contests whose titles start with "[시험용] " (6 minutes, 24 hours, and the fixed time 2026-12-15 09:00) and a few
// drafts in K1. Does not press ai-draft unless RUN_AI=1 (then: 1 OpenRouter call and 1 of setter1's 20 AI calls for the day).
// Accounts: GRADING_SETTER1/2_PASSWORD, GRADING_PLAYER1/2/3_PASSWORD in .env.local (never printed).
import { expect, test, type Page } from "@playwright/test";
import { ACCOUNTS, accessToken, act, footerCheck, isLocal, kstInput, login, pickEverywhere, quiet, rec, rpc, skipLine, stage6, tagCheck, waitUntil, type Who } from "./stage6-helpers";

const s6 = stage6();
test.skip(!s6, "screens-out/stage6-contests.json이 없음: scripts/check-rules-2.mjs를 먼저 실행함");
const K = s6!;
const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 16).replace(/[-:T]/g, "");
const SETTER_TAGS = ["source-text", "source-save", "ai-draft", "question-body", "question-choice-1", "question-choice-2", "question-choice-3",
  "question-choice-4", "question-correct", "question-criterion", "question-evidence", "question-evidence-source", "question-save",
  "question-approve", "result", "leaderboard-link", "logout", "build-sha", "submitter"];
const sentence = (i: number) => `6단계 시험 문장 ${i}번은 숫자 ${i + 100}을 담고 있다.`;

async function fillQuestion(page: Page, body: string, fields: { correct?: string; criterion?: string; evidence?: string } = {}) {
  await page.getByTestId("question-body").fill(body);
  for (let n = 1; n <= 4; n++) await page.getByTestId(`question-choice-${n}`).fill(`${body.slice(0, 8)}-${n}`);
  await page.getByTestId("question-correct").fill(fields.correct ?? "2");
  await page.getByTestId("question-criterion").fill(fields.criterion ?? "");
  await page.getByTestId("question-evidence").fill(fields.evidence ?? sentence(7));
  await page.getByTestId("question-evidence-source").fill("6단계 화면 시험");
}
const draftItem = (page: Page, body: string) => page.locator("li", { hasText: body });
const resultText = async (page: Page) => ((await page.getByTestId("result").first().textContent()) ?? "").trim();

test("T-09, T-17, T-92, T-107, T-120: 채점용 계정 5개의 로그인과 첫 화면", async ({ browser }) => {
  for (const who of ["A", "B", "P", "Q", "R"] as Who[]) {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await login(page, who);
    await expect(page.getByTestId("logout")).toBeVisible();
    const a = ACCOUNTS[who];
    const line = await page.locator("p.actions").first().innerText();
    rec("T-09", `${a.name}: 확인 메일 없이 로그인되고 /role을 거치지 않으며, 역할이 ${a.role}`, `${new URL(page.url()).pathname} ${line.replace(/\s+/g, " ").slice(0, 40)}`, new URL(page.url()).pathname === "/" && line.includes(`${a.name}(${a.role})`));
    if (who === "A") {
      await tagCheck(page, "T-92", "첫 화면(출제자로 로그인 뒤)", ["logout", "contest-new", "contest-link", "build-sha", "submitter"]);
      await footerCheck(page, "첫 화면(로그인 뒤)");
      await page.getByTestId("logout").click();
      await expect(page.getByTestId("login-email")).toBeVisible();
      rec("T-107", "logout 뒤 로그인 칸이 다시 보임", `login-email ${await page.getByTestId("login-email").count()}개, logout ${await page.getByTestId("logout").count()}개`, (await page.getByTestId("logout").count()) === 0);
    }
    if (who === "P") {
      rec("T-17", "응시자의 첫 화면에 contest-new가 없음", `contest-new ${await page.getByTestId("contest-new").count()}개`, (await page.getByTestId("contest-new").count()) === 0);
      await page.goto("/contests/new");
      await expect(page.getByTestId("logout")).toBeVisible(); // back on the first screen
      rec("T-17", "응시자가 /contests/new를 열면 첫 화면으로 보내짐", new URL(page.url()).pathname, new URL(page.url()).pathname === "/");
    }
    await ctx.close();
  }
});

test("T-19, T-50, T-67, T-75, T-94, T-101, T-103, T-113, T-125, T-64, T-76: 시작 전 대회(K1)의 출제자 화면", async ({ browser, baseURL }) => {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, "A");
  await page.goto(`/contests/${K.K1.id}`);
  await expect(page.getByTestId("question-save")).toBeVisible();
  await tagCheck(page, "T-94", "대회 화면(출제자, 시작 전, 초안 있음, 응시 없음)", SETTER_TAGS);
  const approvedBox = page.locator('section[aria-labelledby="approved-title"]');
  rec("T-103", "초안 2개, 승인 1개인 대회: question-approve가 2개이고 승인한 문항 안에는 없음", `전체 ${await page.getByTestId("question-approve").count()}개, 승인한 문항 안 ${await approvedBox.getByTestId("question-approve").count()}개`, (await page.getByTestId("question-approve").count()) === 2 && (await approvedBox.getByTestId("question-approve").count()) === 0);
  rec("T-19", "승인한 문항에는 고치기 링크와 승인 취소 단추가 없음(단추는 삭제뿐)", `링크 ${await approvedBox.getByRole("link").count()}개, 단추: ${(await approvedBox.getByRole("button").allTextContents()).join(",")}`, (await approvedBox.getByRole("link").count()) === 0 && (await approvedBox.getByRole("button").allTextContents()).every((t) => t === "삭제"));
  const empty = await page.getByText("아직 응시가 없습니다.").count();
  rec("T-113", "빈 상태(응시 없는 응시 목록)를 글로 알림", `「아직 응시가 없습니다.」 ${empty}개`, empty === 1);
  rec("T-113", "result에 role=status", String(await page.getByTestId("result").first().getAttribute("role")), (await page.getByTestId("result").first().getAttribute("role")) === "status");

  // T-101: three ways to put the answer number into question-correct
  await fillQuestion(page, "T-101 fill로 넣은 문항");
  await page.getByTestId("question-save").click();
  await expect(draftItem(page, "T-101 fill로 넣은 문항")).toHaveCount(1);
  rec("T-101", "fill('2')로 저장하면 정답이 2번", (await draftItem(page, "T-101 fill로 넣은 문항").locator("ol li").nth(1).innerText()).slice(-4), /\(정답\)$/.test(await draftItem(page, "T-101 fill로 넣은 문항").locator("ol li").nth(1).innerText()));
  await fillQuestion(page, "T-101 press로 넣은 문항", { correct: "" });
  await page.getByTestId("question-correct").click();
  await page.getByTestId("question-correct").pressSequentially("3");
  await page.getByTestId("question-save").click();
  await expect(draftItem(page, "T-101 press로 넣은 문항")).toHaveCount(1);
  rec("T-101", "click 뒤 pressSequentially('3')로 저장하면 정답이 3번", (await draftItem(page, "T-101 press로 넣은 문항").locator("ol li").nth(2).innerText()).slice(-4), /\(정답\)$/.test(await draftItem(page, "T-101 press로 넣은 문항").locator("ol li").nth(2).innerText()));
  const selectFailed = await page.getByTestId("question-correct").selectOption("2", { timeout: 3000 }).then(() => false, () => true);
  rec("T-101", "selectOption('2')는 실패함(글 칸이므로, 설계 6.6절의 가정)", selectFailed ? "실패함" : "됨", selectFailed);

  // T-19: edit one draft, delete another
  await draftItem(page, "T-101 fill로 넣은 문항").getByRole("link", { name: "고치기" }).click();
  await expect(page.getByTestId("question-body")).toHaveValue("T-101 fill로 넣은 문항");
  await page.getByTestId("question-body").fill("T-19 화면에서 고친 초안");
  await page.getByTestId("question-save").click();
  await expect(draftItem(page, "T-19 화면에서 고친 초안")).toHaveCount(1);
  rec("T-19", "초안을 화면에서 고침", `고친 초안 ${await draftItem(page, "T-19 화면에서 고친 초안").count()}개, 옛 초안 ${await draftItem(page, "T-101 fill로 넣은 문항").count()}개`, (await draftItem(page, "T-101 fill로 넣은 문항").count()) === 0);
  await act(page, () => draftItem(page, "T-101 press로 넣은 문항").getByRole("button", { name: "삭제" }).click());
  rec("T-19", "다른 초안을 화면에서 지움", `그 초안이 목록에 ${await draftItem(page, "T-101 press로 넣은 문항").count()}개`, (await draftItem(page, "T-101 press로 넣은 문항").count()) === 0);

  // T-50: a superlative without a criterion cannot be approved from the screen
  await fillQuestion(page, "T-50 가장 큰 숫자가 든 문장은?");
  await page.getByTestId("question-save").click();
  await expect(draftItem(page, "T-50 가장 큰 숫자가 든 문장은?")).toHaveCount(1);
  await act(page, () => draftItem(page, "T-50 가장 큰 숫자가 든 문장은?").getByTestId("question-approve").click());
  await expect(page.getByTestId("result")).toHaveText(/^막힘/);
  rec("T-50", "최상급 표현이 있고 판단 기준이 빈 초안의 question-approve → result가 「막힘」", await resultText(page), /^막힘/.test(await resultText(page)));
  rec("T-104", "막힌 동작의 result가 ^막힘", await resultText(page), /^막힘/.test(await resultText(page)));

  // T-75: answer number 5
  await fillQuestion(page, "T-75 정답 번호 5", { correct: "5" });
  await act(page, () => page.getByTestId("question-save").click());
  await expect(page.getByTestId("result")).toHaveText(/^막힘/);
  const t75 = await resultText(page);
  rec("T-75", "question-correct에 5 → result가 「막힘」이고 제약 이름과 열 이름이 없음", t75, /^막힘/.test(t75) && !/_check|_key|_pkey|correct_choice/.test(t75) && (await draftItem(page, "T-75 정답 번호 5").count()) === 0);
  rec("T-113", "오류 글에 원인이 있음(글은 사람이 읽어 판정함)", t75, t75.length > 6);

  // T-67: a source that no longer holds the approved question's evidence
  await page.getByTestId("source-text").fill("전혀 다른 글");
  await act(page, () => page.getByTestId("source-save").click());
  await expect(page.getByTestId("result")).toHaveText(/^막힘/);
  const t67 = await resultText(page);
  await page.reload();
  await expect(page.getByTestId("source-text")).toBeVisible();
  const kept = (await page.getByTestId("source-text").inputValue()).includes(sentence(1));
  rec("T-67", "승인한 근거가 없는 새 자료의 source-save → 「막힘」이고 자료가 그대로", `${t67} / 자료 ${kept ? "그대로" : "바뀜"}`, /^막힘/.test(t67) && kept);

  // Requests to the route handlers with a login cookie. None of these reaches OpenRouter or counts as an AI call.
  const origin = new URL(baseURL as string).origin;
  const api = `/api/contests/${K.K1.id}/ai-draft`;
  const evil = await quiet(ctx.request.post(api, { headers: { Origin: "https://evil.example" }, data: { source: "" } }));
  const none = await quiet(ctx.request.post(api, { data: { source: "" } }));
  rec("T-76", "출제자의 쿠키로 ai-draft에 다른 출처, Origin 없음 → 403", `HTTP ${evil.status()}, ${none.status()}`, evil.status() === 403 && none.status() === 403);
  for (const who of ["B", "P"] as Who[]) {
    const c = await browser.newContext();
    const p = await c.newPage();
    await login(p, who);
    const codes: string[] = [];
    for (let i = 0; i < (who === "P" ? 5 : 1); i++) {
      const r = await quiet(c.request.post(api, { headers: { Origin: origin }, data: { source: "" } }));
      codes.push(`${r.status()} ${String(((await r.json()) as { result?: string }).result).slice(0, 24)}`);
    }
    rec(who === "B" ? "T-125" : "T-64", `${ACCOUNTS[who].name}의 쿠키로 남의 대회의 ai-draft ${codes.length}회 → 「막힘」`, codes.join(" / "), codes.every((x) => /^(401|403) 막힘/.test(x)));
    await c.close();
  }
  await ctx.close();
});

test("T-01, T-21, T-22, T-88, T-93, T-113: 대회 개최 화면", async ({ browser }) => {
  const ctx = await browser.newContext({ timezoneId: "UTC" });
  const page = await ctx.newPage();
  await login(page, "A");
  await page.getByTestId("contest-new").click();
  await expect(page.getByTestId("contest-title")).toBeVisible();
  await tagCheck(page, "T-93", "대회 개최", ["contest-title", "contest-starts", "contest-ends", "source-text", "contest-save", "logout", "build-sha", "submitter"]);
  await footerCheck(page, "대회 개최");
  const base = Date.now() + 3 * 3600e3;
  const open = async (title: string, starts: string, ends: string) => {
    if (!page.url().endsWith("/contests/new")) { await page.goto("/contests/new"); await expect(page.getByTestId("contest-title")).toBeVisible(); }
    await page.getByTestId("contest-title").fill(title);
    await page.getByTestId("contest-starts").fill(starts);
    await page.getByTestId("contest-ends").fill(ends);
    await page.getByTestId("source-text").fill(sentence(1));
    // either the contest screen opens or `result` says why not
    const moved = await act(page, () => page.getByTestId("contest-save").click());
    if (moved) await expect(page.getByTestId("leaderboard-link")).toBeVisible();
    return moved ? "열림" : await resultText(page);
  };
  const past = await open(`[시험용] 시험2-지난시각-${stamp}`, kstInput(Date.now() - 3600e3).value, kstInput(Date.now() + 3600e3).value);
  rec("T-21", "시작 시각이 1시간 전 → result가 「막힘」이고 대회가 생기지 않음", past, /^막힘/.test(past));
  for (const [label, minutes, wantOpen] of [["5분", 5, false], ["24시간 1분", 24 * 60 + 1, false], ["6분", 6, true], ["24시간", 24 * 60, true]] as [string, number, boolean][]) {
    const got = await open(`[시험용] 시험2-길이${label}-${stamp}`, kstInput(base).value, kstInput(base + minutes * 60_000).value);
    rec("T-22", `길이 ${label} → ${wantOpen ? "대회가 생김" : "「막힘」"}`, got, wantOpen ? got === "열림" : /^막힘/.test(got));
  }
  // T-88 and T-01: a fixed Korean time typed into the form, with the browser in UTC
  const fixed = await open(`[시험용] 시험-시각-${stamp}`, "2026-12-15T09:00", "2026-12-15T09:10");
  const lead = fixed === "열림" ? (await page.locator("p.lead").innerText()).replace(/\s+/g, " ") : fixed;
  rec("T-01", "대회 화면에 넣은 한국 시각이 보임(시작 2026년 12월 15일 09:00, 종료 09:10)", lead, /2026년 12월 15일 09:00/.test(lead) && /2026년 12월 15일 09:10/.test(lead));
  const id = page.url().split("/").pop() as string;
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  const row = (await (await fetch(`${url}/rest/v1/qz_contests?id=eq.${id}&select=starts_at,ends_at`, { headers: { apikey: key as string } })).json()) as { starts_at: string; ends_at: string }[];
  rec("T-88", "화면에서 넣은 2026-12-15T09:00~09:10이 DB에 2026-12-15 00:00:00+00~00:10:00+00으로 저장됨", `${row[0]?.starts_at} ~ ${row[0]?.ends_at}`, Date.parse(row[0]?.starts_at) === Date.parse("2026-12-15T00:00:00Z") && Date.parse(row[0]?.ends_at) === Date.parse("2026-12-15T00:10:00Z"));
  console.log(`T-88의 대회: [시험용] 시험-시각-${stamp} (${id})`);

  // T-113: while the request is on its way the button says so
  await page.goto("/contests/new");
  await expect(page.getByTestId("contest-title")).toBeVisible();
  await page.route("**/contests/new", async (route) => { if (route.request().method() === "POST") await new Promise((r) => setTimeout(r, 1500)); await route.continue(); });
  await page.getByTestId("contest-title").fill("[시험용] x");
  await page.getByTestId("contest-starts").fill(kstInput(Date.now() - 3600e3).value);
  await page.getByTestId("contest-ends").fill(kstInput(Date.now() + 3600e3).value);
  await page.getByTestId("contest-save").click();
  const pending = await page.getByTestId("contest-save").filter({ hasText: "여는 중" }).waitFor({ timeout: 1400 }).then(() => true, () => false);
  rec("T-113", "불러오는 중(요청을 1.5초 늦춤)에 단추의 글이 「여는 중」으로 바뀜", pending ? "여는 중" : "바뀌지 않음", pending);
  await expect(page.getByTestId("result")).toHaveText(/^막힘/);
  await ctx.close();
});

test("T-11, T-16, T-23, T-24, T-27, T-28, T-38, T-65, T-76, T-95, T-117: 시작한 대회의 화면과 쿠키별 응답", async ({ browser, baseURL }) => {
  const open = async (who: Who) => { const c = await browser.newContext(); const p = await c.newPage(); await login(p, who); return { c, p }; };
  const a = await open("A");
  await a.p.goto(`/contests/${K.K2.id}`);
  await expect(a.p.getByText("대회가 시작되어 문항과 자료를 고칠 수 없습니다.")).toBeVisible();
  const editing = ["source-text", "source-save", "ai-draft", "question-body", "question-save", "question-approve"];
  const counts = await Promise.all(editing.map((t) => a.p.getByTestId(t).count()));
  const deletes = await a.p.getByRole("button", { name: "삭제" }).count();
  rec("T-27", "시작 뒤 출제자의 대회 화면에 문항 넣기 칸, question-save, question-approve, 삭제 단추, source-save, ai-draft가 없음", `${editing.map((t, i) => `${t} ${counts[i]}`).join(", ")}, 삭제 ${deletes}`, counts.every((c) => c === 0) && deletes === 0);
  rec("T-16", "출제자의 자기 대회 화면에 start-attempt가 없음", `start-attempt ${await a.p.getByTestId("start-attempt").count()}개`, (await a.p.getByTestId("start-attempt").count()) === 0);
  await a.p.goto(`/contests/${K.K2.id}/attempt`);
  await expect(a.p.getByTestId("leaderboard-link")).toBeVisible();
  rec("T-11", "출제자가 자기 대회의 /attempt를 열면 대회 화면으로 보내짐", new URL(a.p.url()).pathname.replace(K.K2.id, "<K2>"), a.p.url().endsWith(`/contests/${K.K2.id}`));

  const p = await open("P");
  for (const [k, n] of [[K.K4, 4], [K.K5, 21]] as const) {
    await p.p.goto(`/contests/${k.id}`);
    await expect(p.p.getByText(/승인한 문항이 5개 이상 20개 이하일 때만 응시할 수 있습니다/)).toBeVisible();
    rec("T-24", `승인 ${n}개인 대회: 안내가 보이고 start-attempt가 없음`, `start-attempt ${await p.p.getByTestId("start-attempt").count()}개`, (await p.p.getByTestId("start-attempt").count()) === 0);
  }
  await p.p.goto(`/contests/${K.K1.id}`);
  await expect(p.p.getByText("대회가 시작되면 응시할 수 있습니다.")).toBeVisible();
  rec("T-23", "시작 전 대회(K1): 응시자에게 start-attempt가 없음", `start-attempt ${await p.p.getByTestId("start-attempt").count()}개`, (await p.p.getByTestId("start-attempt").count()) === 0);
  rec("T-11", "응시자의 대회 화면에 문항 넣기 칸이 없음", `question-body ${await p.p.getByTestId("question-body").count()}개`, (await p.p.getByTestId("question-body").count()) === 0);
  await p.p.goto(`/contests/${K.K6.id}`);
  await expect(p.p.getByRole("link", { name: "이어 풀기" })).toBeVisible();
  rec("T-28", "응시를 시작하고 내지 않은 대회(K6): start-attempt 대신 이어 풀기가 보임", `이어 풀기 1개, start-attempt ${await p.p.getByTestId("start-attempt").count()}개`, (await p.p.getByTestId("start-attempt").count()) === 0);

  const q = await open("Q");
  await q.p.goto(`/contests/${K.K6.id}`);
  await expect(q.p.getByTestId("start-attempt")).toBeVisible();
  rec("T-24", "승인 20개인 대회: 응시 전인 응시자에게 start-attempt가 보임", "start-attempt 1개", true);
  await tagCheck(q.p, "T-95", "대회 화면(응시자, 응시 전)", ["start-attempt", "leaderboard-link", "result", "logout", "build-sha", "submitter"]);
  await footerCheck(q.p, "대회 화면(응시자)");
  await q.c.close();
  const r = await open("R");
  await r.p.goto(`/contests/${K.K3.id}`);
  await expect(r.p.getByTestId("leaderboard-link")).toBeVisible();
  const ended = await r.p.getByText("대회가 끝나 응시를 시작할 수 없습니다.").count();
  if (ended === 0 && (await r.p.getByTestId("start-attempt").count()) === 1) skipLine("T-23", "끝난 대회(K3): start-attempt가 없음", "K3이 아직 끝나지 않았음(scripts/check-rules-2.mjs가 끝난 뒤 실행함)");
  else rec("T-23", "끝난 대회(K3): 응시자에게 start-attempt가 없음", `안내 ${ended}개, start-attempt ${await r.p.getByTestId("start-attempt").count()}개`, ended === 1 && (await r.p.getByTestId("start-attempt").count()) === 0);
  await r.c.close();

  // T-38 and T-76: the leave count of P's open attempt on K6, read on both sides
  await p.p.getByRole("link", { name: "이어 풀기" }).click();
  await expect(p.p.getByTestId("attempt-question")).toHaveCount(20);
  const readLeave = async () => Number(((await p.p.locator(".attempt-bar").innerText()).match(/(\d+)번 벗어났습니다/) ?? [])[1]);
  const setterLeave = async () => { await a.p.goto(`/contests/${K.K6.id}`); await expect(a.p.getByTestId("leave-count")).toHaveCount(1); return Number(await a.p.getByTestId("leave-count").innerText()); };
  const shown = await setterLeave();
  await p.p.reload();
  await expect(p.p.getByTestId("attempt-question")).toHaveCount(20);
  rec("T-38", "출제자의 응시 목록의 leave-count가 응시 화면의 벗어난 횟수와 같음", `출제자 화면 ${shown}, 응시 화면 ${await readLeave()}`, shown === (await readLeave()));
  await tagCheck(a.p, "T-94", "대회 화면(출제자, 시작 뒤, 응시 있음)", ["leave-count", "result", "leaderboard-link", "logout", "build-sha", "submitter"]);
  // the attempt screen is closed first: while it is open, the browser itself may record a leave
  await p.p.goto("/");
  await expect(p.p.getByTestId("logout")).toBeVisible();
  await p.p.waitForTimeout(1500);
  const base = await setterLeave();
  const leave = `/api/attempts/${K.attempts.P_K6}/leave`;
  const evil = await quiet(p.c.request.post(leave, { headers: { Origin: "https://evil.example" } }));
  const none = await quiet(p.c.request.post(leave));
  const after = await setterLeave();
  rec("T-76", "응시자의 쿠키로 leave에 다른 출처, Origin 없음 → 403이고 leave_count가 그대로", `HTTP ${evil.status()}, ${none.status()}, leave-count ${base} → ${after}`, evil.status() === 403 && none.status() === 403 && after === base);

  // T-65: the text of a correct choice of K2 ("1-나") must not be in what an outsider or a player receives
  const anon = await browser.newContext();
  const hits: string[] = [];
  for (const [label, req] of [["쿠키 없음", anon.request], ["응시자의 쿠키", p.c.request]] as const) {
    for (const headers of [{}, { RSC: "1" }] as Record<string, string>[]) {
      const body = await (await quiet(req.get(`/contests/${K.K2.id}`, { headers }))).text();
      hits.push(`${label}${"RSC" in headers ? "(RSC)" : ""} ${(body.match(/[1-5]-나/g) ?? []).length}`);
    }
  }
  const setterBody = await (await quiet(a.c.request.get(`/contests/${K.K2.id}`))).text();
  rec("T-65", "출제자가 연 뒤에도 쿠키 없는 요청과 응시자의 요청(HTML, RSC)에 정답 선택지의 글이 0건", `${hits.join(", ")} (출제자 본인의 응답에는 ${(setterBody.match(/[1-5]-나/g) ?? []).length}건)`, hits.every((h) => h.endsWith(" 0")) && /[1-5]-나/.test(setterBody));
  await anon.close();

  // T-117: cache headers for signed-in responses (judged on the deployed app only)
  if (isLocal(baseURL)) skipLine("T-117", "출제자와 응시자의 쿠키로 받은 응답의 Cache-Control에 private과 no-store", "배포 앱에서만 판정함(로컬 개발 서버의 머리글은 다름)");
  else {
    for (const [who, ctx] of [["출제자", a.c], ["응시자", p.c]] as const) {
      const bad: string[] = [];
      for (const path of ["/", `/contests/${K.K2.id}`, `/contests/${K.K2.id}/attempt`, `/contests/${K.K2.id}/my`]) {
        for (const headers of [{}, { RSC: "1" }] as Record<string, string>[]) {
          const res = await quiet(ctx.request.get(path, { headers, maxRedirects: 0 }));
          const cc = res.headers()["cache-control"] ?? "";
          const hit = res.headers()["x-vercel-cache"] ?? "";
          if (!(cc.includes("private") && cc.includes("no-store")) || hit === "HIT") bad.push(`${path.replace(K.K2.id, "<K2>")}${"RSC" in headers ? "(RSC)" : ""} [${res.status()}] ${cc || "(없음)"} ${hit}`);
        }
      }
      rec("T-117", `${who}의 쿠키: 주소 4개의 HTML과 RSC 응답 8개 모두 private, no-store이고 x-vercel-cache가 HIT이 아님`, bad.length ? bad.join(" / ") : "8개 모두 맞음", bad.length === 0);
    }
  }
  await a.c.close();
  await p.c.close();
});

test("T-04, T-29, T-30, T-31, T-32, T-36, T-42, T-47, T-97, T-98, T-102, T-104: K2의 응시(5분 5초를 기다림)", async ({ browser }) => {
  test.setTimeout(12 * 60_000);
  const start = async (who: Who) => {
    const c = await browser.newContext();
    const p = await c.newPage();
    await login(p, who);
    await p.getByTestId("contest-link").filter({ hasText: K.K2.title }).click();
    await expect(p.getByTestId("start-attempt")).toBeVisible();
    await p.getByTestId("start-attempt").click();
    await expect(p.getByTestId("attempt-question")).toHaveCount(5);
    return { c, p, at: Date.now() };
  };
  const q = await start("Q");
  const r = await start("R");
  await tagCheck(q.p, "T-97", "응시 화면(제출 전)", ["attempt-question", "answer-choice", "submit-answers", "result", "logout", "build-sha", "submitter"]);
  await footerCheck(q.p, "응시 화면");

  // T-102: element kinds
  const first = q.p.getByTestId("attempt-question").first();
  const kinds = await q.p.getByTestId("attempt-question").evaluateAll((els) => els.map((e) => `${e.tagName}:${e.querySelectorAll('[data-testid="answer-choice"]').length}`));
  rec("T-102", "attempt-question은 fieldset이고 안에 answer-choice 4개", kinds.join(" "), kinds.every((k) => k === "FIELDSET:4"));
  const saved = () => q.p.waitForResponse((res) => res.request().method() === "POST" && res.url().includes("/attempt"));
  let radiosOk = true;
  for (let i = 0; i < 4; i++) {
    const done = saved();
    await first.getByTestId("answer-choice").nth(i).click();
    await done;
    const states = await first.locator('input[type="radio"]').evaluateAll((els) => els.map((e) => (e as HTMLInputElement).checked));
    if (!(states[i] && states.filter(Boolean).length === 1)) radiosOk = false;
  }
  rec("T-102", "answer-choice를 누르면 그 안의 라디오 단추만 골라짐(4개를 차례로 누름)", radiosOk ? "4번 모두 1개만 골라짐" : "어긋남", radiosOk);

  // T-36: two attempts of the same contest are shuffled differently
  const layout = (p: Page) => p.getByTestId("attempt-question").evaluateAll((els) => els.map((e) => (e.textContent ?? "").replace(/\s+/g, " ")).join(" | "));
  rec("T-36", "두 응시의 문항 순서나 선택지 순서가 1곳 이상 다름", (await layout(q.p)) === (await layout(r.p)) ? "같음" : "다름", (await layout(q.p)) !== (await layout(r.p)));

  // T-30: two picks survive a reload and the way back from the first screen
  const picks = async () => (await q.p.locator('[data-testid="attempt-question"] input[type="radio"]').evaluateAll((els) => els.map((e) => ((e as HTMLInputElement).checked ? "1" : "0")).join("")));
  { const done = saved(); await q.p.getByTestId("attempt-question").nth(1).getByTestId("answer-choice").nth(2).click(); await done; }
  const before = { layout: await layout(q.p), picks: await picks() };
  await q.p.reload();
  await expect(q.p.getByTestId("attempt-question")).toHaveCount(5);
  rec("T-30", "새로 고친 뒤 문항 순서와 고른 위치가 그대로", (await layout(q.p)) === before.layout && (await picks()) === before.picks ? "그대로" : `바뀜(${before.picks} → ${await picks()})`, (await layout(q.p)) === before.layout && (await picks()) === before.picks);
  await q.p.goto("/");
  await q.p.getByTestId("contest-link").filter({ hasText: K.K2.title }).click();
  await expect(q.p.getByRole("link", { name: "이어 풀기" })).toBeVisible();
  rec("T-28", "진행 중인 응시가 있는 대회 화면에 start-attempt가 없음", `start-attempt ${await q.p.getByTestId("start-attempt").count()}개`, (await q.p.getByTestId("start-attempt").count()) === 0);
  await q.p.getByRole("link", { name: "이어 풀기" }).click();
  await expect(q.p.getByTestId("attempt-question")).toHaveCount(5);
  rec("T-30", "첫 화면을 거쳐 이어 풀기로 돌아와도 그대로", (await layout(q.p)) === before.layout && (await picks()) === before.picks ? "그대로" : "바뀜", (await layout(q.p)) === before.layout && (await picks()) === before.picks);

  // both players pick the correct choice ("n-나") everywhere
  for (const who of [q, r]) await pickEverywhere(who.p, /-나$/);

  // T-47: the request a player could send from the browser console, with this session's token
  const token = await accessToken(q.c);
  const sb = { url: process.env.NEXT_PUBLIC_SUPABASE_URL as string, key: process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string };
  const viaConsole = await q.p.evaluate(async ({ sb, token, args }) => {
    const send = (fn: string, body: object) => fetch(`${sb.url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { apikey: sb.key, Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }).then(async (x) => `${x.status} ${((await x.json()) as { message?: string }).message ?? ""}`);
    return [await send("qz_approve_question", args.approve), await send("qz_create_contest", args.create)];
  }, { sb, token, args: { approve: { p_question_id: K.K1.drafts[0] }, create: { p_title: "[시험용] x", p_starts_at: "2026-12-20T09:00", p_ends_at: "2026-12-20T10:00", p_source: "s" } } });
  rec("T-47", "응시자의 브라우저에서 fetch로 보낸 qz_approve_question과 qz_create_contest → 둘 다 막힘", viaConsole.map((x) => x.slice(0, 40)).join(" / "), viaConsole.every((x) => /^4\d\d 막힘:/.test(x)));

  // T-32: R hands in at 4 minutes 55 seconds; the time left on screen matches the server's
  await waitUntil(r.p, r.at + 293_000);
  const server = (await rpc("qz_get_attempt", { p_contest_id: K.K2.id }, await accessToken(r.c))).body as { remaining_seconds: number };
  const bar = (await r.p.locator(".attempt-bar").innerText()).match(/남은 시간 (\d+)분 (\d+)초/);
  const onScreen = bar ? Number(bar[1]) * 60 + Number(bar[2]) : NaN;
  rec("T-32", "화면의 남은 시간이 qz_get_attempt의 남은 초와 2초 안에서 같음", `화면 ${onScreen}초, 서버 ${server.remaining_seconds}초`, Math.abs(onScreen - server.remaining_seconds) <= 2);
  await waitUntil(r.p, r.at + 295_000);
  await r.p.getByTestId("submit-answers").click();
  await expect(r.p.getByTestId("my-answers-link")).toBeVisible();
  rec("T-32", "4분 55초의 제출 → result가 「제출」로 시작함", await resultText(r.p), /^제출/.test(await resultText(r.p)));
  await tagCheck(r.p, "T-98", "응시 화면(제출 뒤)", ["attempt-question", "answer-choice", "submit-answers", "result", "my-answers-link", "leaderboard-link", "logout", "build-sha", "submitter"]);
  const locked = await r.p.locator('[data-testid="attempt-question"] input[type="radio"]').evaluateAll((els) => els.every((e) => (e as HTMLInputElement).matches(":disabled")));
  rec("T-29", "제출한 응시의 화면에서 answer-choice와 submit-answers를 누를 수 없음", `라디오 ${locked ? "모두 disabled" : "눌림"}, submit-answers ${(await r.p.getByTestId("submit-answers").isDisabled()) ? "disabled" : "눌림"}`, locked && (await r.p.getByTestId("submit-answers").isDisabled()));

  // T-31: Q hands in at 5 minutes 5 seconds with every answer right
  await waitUntil(q.p, q.at + 305_000);
  await q.p.getByTestId("submit-answers").click();
  await expect(q.p.getByTestId("my-answers-link")).toBeVisible();
  rec("T-31", "정답을 모두 고르고 5분 5초에 화면에서 제출 → result가 「지각」으로 시작함", await resultText(q.p), /^지각/.test(await resultText(q.p)));
  rec("T-104", "지각 제출의 result가 ^지각", await resultText(q.p), /^지각/.test(await resultText(q.p)));
  await q.p.getByTestId("my-answers-link").click();
  await expect(q.p.getByTestId("my-score")).toBeVisible();
  rec("T-31", "지각한 응시의 my-score가 0", await q.p.getByTestId("my-score").innerText(), (await q.p.getByTestId("my-score").innerText()) === "0");
  const rowsInside = await q.p.getByTestId("my-answers").evaluate((box) => ({ score: box.querySelectorAll('[data-testid="my-score"]').length, rows: box.querySelectorAll('[data-testid="my-answer-row"]').length, choices: [...box.querySelectorAll('[data-testid="my-answer-row"]')].filter((row) => row.querySelectorAll('[data-testid="my-choice"]').length === 1).length, correct: box.querySelectorAll('[data-testid="correct-choice"]').length }));
  rec("T-04", "my-answers 안에 my-score 1개, my-answer-row 5개, 행마다 my-choice 1개, 공개 전이라 correct-choice 0개", JSON.stringify(rowsInside), rowsInside.score === 1 && rowsInside.rows === 5 && rowsInside.choices === 5 && rowsInside.correct === 0);
  await tagCheck(q.p, "T-99", "내 답안(공개 전)", ["my-answers", "my-score", "my-answer-row", "my-choice", "leaderboard-link", "logout", "build-sha", "submitter"]);
  await footerCheck(q.p, "내 답안");

  // T-42: the leaderboard of K2 holds only the attempts handed in on time
  await q.p.getByTestId("leaderboard-link").click();
  await expect(q.p.getByTestId("leaderboard-row").first()).toBeVisible();
  const names = (await q.p.getByTestId("name").allTextContents()).sort().join(", ");
  rec("T-42", "K2의 순위표에 기한 안에 낸 응시자1과 응시자3만 있음(지각한 응시자2, 내지 않은 출제자2가 없음)", names, names === "응시자1, 응시자3");
  await q.c.close();
  await r.c.close();
});

test("T-08, T-48, T-49: ai-draft(RUN_AI=1일 때만)", async ({ browser, baseURL }) => {
  test.skip(process.env.RUN_AI !== "1", "RUN_AI=1일 때만 실행함: OpenRouter 호출 1회와 채점용 출제자 1의 하루 20회 가운데 1회를 씀");
  test.setTimeout(3 * 60_000);
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await login(page, "A");
  await page.goto(`/contests/${K.K1.id}`);
  await expect(page.getByTestId("ai-draft")).toBeVisible();
  const before = await page.getByText("(AI 초안)").count();
  await page.getByTestId("ai-draft").click();
  await page.waitForTimeout(1500);
  // the button is disabled while the first request runs, so the second press within 10 seconds is sent as a request
  const second = await quiet(ctx.request.post(`/api/contests/${K.K1.id}/ai-draft`, { headers: { Origin: new URL(baseURL as string).origin }, data: { source: "" } }));
  const secondText = String(((await second.json()) as { result?: string }).result);
  rec("T-48", "10초 안의 두 번째 ai-draft 요청 → 「막힘」", `HTTP ${second.status()} ${secondText}`, second.status() === 403 && /^막힘/.test(secondText));
  await expect(page.getByTestId("ai-draft")).toBeEnabled({ timeout: 90_000 });
  await page.waitForTimeout(1500); // the screen redraws after the request
  const after = await page.getByText("(AI 초안)").count();
  const result = await resultText(page);
  rec("T-08", "ai-draft 1회: 초안이 1개 생기거나, result가 「실패」로 시작하고 손으로 넣는 칸을 안내함", `AI 초안 ${before} → ${after}개, result 「${result.slice(0, 60)}」`, after === before + 1 || /^실패: .*손으로 문항을 넣을 수 있습니다/.test(result));
  if (/^실패/.test(result)) {
    const focused = await page.evaluate(() => { const a = document.activeElement; return a ? `${a.tagName.toLowerCase()}${a.getAttribute("data-testid") ? `[${a.getAttribute("data-testid")}]` : ""}` : "(없음)"; });
    rec("T-49", "실패하면 초점이 question-body로 감", `초점: ${focused}`, focused === "textarea[question-body]");
    rec("T-104", "실패한 동작의 result가 ^실패", result.slice(0, 40), /^실패/.test(result));
  }
  await ctx.close();
});
