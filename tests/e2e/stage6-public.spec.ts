// 2026-11-30 19:00 KST
// Stage 6, the screens and requests that need no login (test plan T-06, T-07, T-11, T-43, T-64, T-76, T-90, T-91,
// T-96, T-100, T-105, T-106, T-112, T-120).
//   BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test stage6-public
// Changes nothing: it only reads screens and sends requests that the app must refuse.
// When scripts/check-rules-2.mjs has been run first, the tie contest (K7) and the fixed-time contest (T-89) are used;
// otherwise the first contest on the first screen is used and the checks that need rows are skipped.
import { expect, test } from "@playwright/test";
import { footerCheck, rec, skipLine, stage6, tagCheck, tagsOn } from "./stage6-helpers";

const s6 = stage6();

test("T-91, T-106, T-120: 첫 화면(로그인 전)", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByTestId("contest-link").first()).toBeVisible();
  await tagCheck(page, "T-91", "첫 화면(로그인 전)", ["login-email", "login-password", "login-submit", "login-github", "contest-link", "build-sha", "submitter"]);
  await footerCheck(page, "첫 화면(로그인 전)");
  const counts = await Promise.all(["login-email", "login-password", "login-submit", "login-github"].map((t) => page.getByTestId(t).count()));
  rec("T-106", "로그인 칸 4개가 첫 화면에 1개씩 있음", counts.join(", "), counts.every((c) => c === 1));
  const editing = await Promise.all(["question-body", "question-approve", "start-attempt"].map((t) => page.getByTestId(t).count()));
  rec("T-106", "문항 칸, 승인 단추, start-attempt는 첫 화면에 없음", editing.join(", "), editing.every((c) => c === 0));
  rec("T-106", "대회 목록에 접힌 묶음(details)이 없음", `details ${await page.locator("details").count()}개`, (await page.locator("details").count()) === 0);

  // order and names: compared with the public list read straight from the DB (new contests first, test contests below)
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;
  if (!url || !key) {
    skipLine("T-106", "모든 대회의 contest-link가 한 화면에 있고 새 대회가 위, 시험용 대회가 아래", "NEXT_PUBLIC_SUPABASE_URL과 공개 키가 없어 DB의 목록과 대조하지 못함");
    return;
  }
  const r = await fetch(`${url}/rest/v1/qz_contests?select=id,title,created_at&order=created_at.desc`, { headers: { apikey: key } });
  const rows = (await r.json()) as { id: string; title: string }[];
  await page.reload(); // the list may have grown between the two reads
  await expect(page.getByTestId("contest-link").first()).toBeVisible();
  const onScreen = await page.getByTestId("contest-link").evaluateAll((els) => els.map((e) => ({ id: (e.getAttribute("href") ?? "").split("/").pop() as string, text: (e.textContent ?? "").trim() })));
  const isTest = (t: string) => t.startsWith("[시험용] ");
  const want = [...rows.filter((x) => !isTest(x.title)), ...rows.filter((x) => isTest(x.title))];
  const sameOrder = want.length === onScreen.length && want.every((x, i) => x.id === onScreen[i].id);
  const sameText = sameOrder && want.every((x, i) => onScreen[i].text === x.title.trim());
  rec("T-106", "모든 대회의 contest-link가 한 화면에 있고, 새 대회가 위, 시험용 대회가 그 아래", `DB ${want.length}개, 화면 ${onScreen.length}개, 순서 ${sameOrder ? "같음" : "다름"}`, sameOrder);
  rec("T-106", "링크 글이 대회 이름임", sameText ? "모두 같음" : "다른 링크가 있음", sameText);
  const heading = await page.getByRole("heading", { name: "시험용 대회" }).count();
  rec("T-106", "시험용 대회가 있으면 「시험용 대회」 묶음의 제목이 보임", `제목 ${heading}개, 시험용 대회 ${rows.filter((x) => isTest(x.title)).length}개`, rows.some((x) => isTest(x.title)) ? heading === 1 : heading === 0);
});

test("T-06, T-11, T-43, T-96, T-100, T-105, T-112, T-120: 외부인의 대회 화면과 순위표", async ({ page }) => {
  await page.goto("/");
  const link = s6 ? page.getByTestId("contest-link").filter({ hasText: s6.K7.title }) : page.getByTestId("contest-link").first();
  await expect(link).toBeVisible();
  const titles: string[] = [await page.title()];
  await link.click(); // T-06: from the first screen, by contest-link
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  const contestUrl = page.url();
  const id = contestUrl.split("/").pop() as string;
  await tagCheck(page, "T-96", "대회 화면(외부인)", ["leaderboard-link", "build-sha", "submitter"]);
  const here = (await tagsOn(page)).sort().join(", ");
  rec("T-11", "외부인의 대회 화면에는 머리 정보와 leaderboard-link만 있음(표지: build-sha, leaderboard-link, result, submitter)", here, here === "build-sha, leaderboard-link, result, submitter");
  await footerCheck(page, "대회 화면(외부인)");
  titles.push(await page.title());

  for (const path of ["/contests/new", `/contests/${id}/attempt`, `/contests/${id}/my`]) {
    await page.goto(path);
    await expect(page.getByTestId("login-email")).toBeVisible(); // wait for the screen the app sends us to
    rec("T-11", `외부인이 ${path.replace(id, "<대회>")}를 열면 첫 화면으로 보내짐`, new URL(page.url()).pathname, new URL(page.url()).pathname === "/");
  }

  await page.goto(contestUrl);
  await page.getByTestId("leaderboard-link").click();
  await expect(page).toHaveURL(/\/leaderboard$/);
  titles.push(await page.title());
  await footerCheck(page, "순위표");
  const rows = await page.getByTestId("leaderboard-row").count();
  if (rows === 0) {
    skipLine("T-06", "로그인 없이 leaderboard-row가 보임", "이 대회의 순위표에 행이 없음(scripts/check-rules-2.mjs를 먼저 실행함)");
  } else {
    rec("T-06", "로그인 없이 첫 화면의 contest-link와 leaderboard-link만 눌러 leaderboard-row가 보임", `행 ${rows}개`, rows > 0);
    await tagCheck(page, "T-100", "순위표", ["leaderboard-row", "rank", "name", "score", "elapsed", "build-sha", "submitter"]);
    const inner = await page.getByTestId("leaderboard-row").first().evaluate((row) => [...row.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid")).join(", "));
    rec("T-43", "leaderboard-row 안의 표지는 rank, name, score, elapsed뿐", inner, inner === "rank, name, score, elapsed");
    const body = (await page.locator("body").innerText());
    rec("T-43", "순위표 화면에 @가 없음", body.includes("@") ? "@ 있음" : "@ 없음", !body.includes("@"));
    const cells = await page.locator('[data-testid="rank"], [data-testid="score"], [data-testid="elapsed"]').allTextContents();
    rec("T-105", "rank, score, elapsed의 글이 숫자뿐(^\\d+$)", cells.join(" "), cells.length === rows * 3 && cells.every((c) => /^\d+$/.test(c)));
    if (s6) {
      const ranks = (await page.getByTestId("rank").allTextContents()).join(",");
      const names = (await page.getByTestId("name").allTextContents()).join(",");
      rec("T-05", "동점 대회의 순위표: 이름은 표시 이름, 순위는 1, 1, 3", `${names} / ${ranks}`, ranks === "1,1,3" && names.split(",").every((n) => /^응시자[123]$/.test(n)));
    }
  }

  // T-112: every screen has its own tab title; the links back go where they say
  rec("T-112", "첫 화면, 대회 화면, 순위표의 탭 제목이 있고 서로 다름", titles.join(" / "), titles.every((t) => t.length > 0) && new Set(titles).size === titles.length);
  await page.getByRole("link", { name: "대회로 돌아가기" }).click();
  await expect(page).toHaveURL(contestUrl);
  rec("T-112", "순위표의 「대회로 돌아가기」가 그 대회 화면으로 감", new URL(page.url()).pathname.replace(id, "<대회>"), page.url() === contestUrl);
  await page.getByRole("link", { name: "대회 목록" }).click();
  await expect(page.getByTestId("contest-link").first()).toBeVisible();
  rec("T-112", "대회 화면의 「대회 목록」이 첫 화면으로 감", new URL(page.url()).pathname, new URL(page.url()).pathname === "/");
});

test("T-07: login-github를 누르면 깃허브의 인증 화면으로 감", async ({ page }) => {
  await page.goto("/");
  await page.getByTestId("login-github").click();
  await page.waitForURL(/^https:\/\/github\.com\//, { timeout: 30_000 }).catch(() => {});
  const u = new URL(page.url());
  rec("T-07", "주소가 https://github.com/의 인증 화면으로 바뀜(인증 뒤의 주소는 사람이 확인함)", `${u.origin}${u.pathname}`, u.origin === "https://github.com");
});

test("T-90: 브라우저 시간대가 달라도 대회의 시각이 한국 시각으로 보임", async ({ browser }) => {
  if (!s6?.T89) {
    skipLine("T-90", "UTC와 America/New_York에서 모두 2026년 12월 15일 09:00~09:10", "scripts/check-rules-2.mjs가 만든 시각 대회의 id가 없음");
    return;
  }
  const seen: string[] = [];
  for (const timezoneId of ["UTC", "America/New_York"]) {
    const ctx = await browser.newContext({ timezoneId });
    const page = await ctx.newPage();
    await page.goto(`/contests/${s6.T89}`);
    await expect(page.getByTestId("leaderboard-link")).toBeVisible();
    const lead = (await page.locator("p.lead").innerText()).replace(/\s+/g, " ");
    seen.push(lead);
    rec("T-90", `${timezoneId}: 시작 2026년 12월 15일 09:00, 종료 09:10(한국 시각)`, lead, /2026년 12월 15일 09:00/.test(lead) && /2026년 12월 15일 09:10/.test(lead));
    await ctx.close();
  }
  rec("T-90", "두 시간대에서 같은 글", seen[0] === seen[1] ? "같음" : "다름", seen[0] === seen[1]);
});

test("T-64, T-76: 쿠키 없이 경로 처리기에 보낸 요청", async ({ page, request, baseURL }) => {
  await page.goto("/");
  const href = await page.getByTestId("contest-link").first().getAttribute("href");
  const id = (href ?? "").split("/").pop() as string;
  const origin = new URL(baseURL as string).origin;
  const fake = "00000000-0000-0000-0000-000000000000";
  const targets: [string, string][] = [
    ["/api/contests/<대회>/result", `/api/contests/${id}/result`],
    ["/api/attempts/<응시>/leave", `/api/attempts/${fake}/leave`],
    ["/api/contests/<대회>/ai-draft", `/api/contests/${id}/ai-draft`],
  ];
  for (const [label, path] of targets) {
    const evil = await request.post(path, { headers: { Origin: "https://evil.example" }, data: {} });
    rec("T-76", `${label}에 다른 출처(Origin: https://evil.example) → 403`, `HTTP ${evil.status()}`, evil.status() === 403);
    const none = await request.post(path, { data: {} });
    rec("T-76", `${label}에 Origin 머리 없이 → 403`, `HTTP ${none.status()}`, none.status() === 403);
  }
  // T-64: five posts with this app's own Origin and no login. The handler must stop before qz_ai_precheck and OpenRouter.
  const codes: number[] = [];
  for (let i = 0; i < 5; i++) codes.push((await request.post(`/api/contests/${id}/ai-draft`, { headers: { Origin: origin }, data: { source: "" } })).status());
  rec("T-64", "쿠키 없는 ai-draft 요청 5회(같은 출처) → 모두 401이나 403", codes.join(", "), codes.every((c) => c === 401 || c === 403));
});
