// 2026-11-30 19:20 KST
// Stage 6, the screens tied to the clock, on a 6-minute contest that this test opens itself
// (test plan T-23, T-33, T-40, T-46, T-99, T-104; a draft approved on screen for T-103).
//   BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test stage6-short
// Takes about 16 minutes: the contest starts about 3 minutes after the test begins, lasts 6 minutes, and its answers
// open 5 minutes after it ends. Leaves 1 contest whose title starts with "[시험용] ". Does not press ai-draft.
// Needs no file from scripts/check-rules-2.mjs and can run at the same time as stage6-flow (other contests).
// Accounts: GRADING_SETTER1_PASSWORD, GRADING_PLAYER1/2/3_PASSWORD in .env.local (never printed).
import { expect, test, type Page } from "@playwright/test";
import { footerCheck, kstInput, login, pickEverywhere, rec, tagCheck, waitUntil } from "./stage6-helpers";

const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 16).replace(/[-:T]/g, "");
const title = `[시험용] 시험2-짧은화면-${stamp}`;
const source = Array.from({ length: 6 }, (_, i) => `짧은 대회 문장 ${i + 1}번은 숫자 ${i + 41}을 담고 있다.`).join("\n");
const resultText = async (page: Page) => ((await page.getByTestId("result").first().textContent()) ?? "").trim();
const clock = (ms: number) => new Date(ms + 9 * 3600e3).toISOString().slice(11, 19);

async function fillQuestion(page: Page, i: number) {
  await page.getByTestId("question-body").fill(`${i}번 짧은 대회 문장이 담은 숫자는?`);
  for (let n = 1; n <= 4; n++) await page.getByTestId(`question-choice-${n}`).fill(`${i}-${["가", "나", "다", "라"][n - 1]}`);
  await page.getByTestId("question-correct").fill("2");
  await page.getByTestId("question-criterion").fill("");
  await page.getByTestId("question-evidence").fill(`짧은 대회 문장 ${i}번은 숫자 ${i + 40}을 담고 있다.`);
  await page.getByTestId("question-evidence-source").fill("6단계 화면 시험");
}
test("T-23, T-33, T-40, T-46, T-99, T-103, T-104: 6분 대회의 종료와 정답 공개", async ({ browser }) => {
  test.setTimeout(22 * 60_000);
  const setterCtx = await browser.newContext();
  const setter = await setterCtx.newPage();
  await login(setter, "A");
  await setter.getByTestId("contest-new").click();
  await expect(setter.getByTestId("contest-title")).toBeVisible();
  const start = kstInput(Date.now() + 150_000);
  const end = start.ms + 6 * 60_000;
  const reveal = end + 5 * 60_000;
  await setter.getByTestId("contest-title").fill(title);
  await setter.getByTestId("contest-starts").fill(start.value);
  await setter.getByTestId("contest-ends").fill(kstInput(end).value);
  await setter.getByTestId("source-text").fill(source);
  await setter.getByTestId("contest-save").click();
  await expect(setter).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  const contestUrl = setter.url();
  console.log(`대회: ${title} (${contestUrl.split("/").pop()}), 시작 ${clock(start.ms)}, 종료 ${clock(end)}, 공개 ${clock(reveal)}(한국 시각)`);
  for (let i = 1; i <= 6; i++) {
    await fillQuestion(setter, i);
    await setter.getByTestId("question-save").click();
    await expect(setter.locator("li", { hasText: `${i}번 짧은 대회 문장이 담은 숫자는?` })).toHaveCount(1);
  }
  rec("T-103", "초안 6개일 때 question-approve가 6개", `${await setter.getByTestId("question-approve").count()}개`, (await setter.getByTestId("question-approve").count()) === 6);
  for (let i = 1; i <= 5; i++) {
    await setter.getByTestId("question-approve").first().click(); // drafts are listed in the order they were saved
    await expect(setter.getByTestId("question-approve")).toHaveCount(6 - i);
  }
  rec("T-103", "5개를 승인하면 question-approve가 남은 초안 1개에만 있음", `${await setter.getByTestId("question-approve").count()}개`, (await setter.getByTestId("question-approve").count()) === 1);
  if (Date.now() > start.ms - 10_000) throw new Error("준비가 시작 시각까지 끝나지 않았음. 다시 실행함");

  // T-46 (second half): a setter tab opened before the start still shows the form after the start
  const stale = await setterCtx.newPage();
  await stale.goto(contestUrl);
  await expect(stale.getByTestId("question-save")).toBeVisible();
  await fillQuestion(stale, 7);

  await waitUntil(setter, start.ms + 3000);
  await stale.getByTestId("question-save").click();
  await expect(stale.getByTestId("result")).toHaveText(/^막힘/);
  rec("T-46", "시작 전에 연 출제자 탭에서 시작 뒤 question-save → result가 「막힘」으로 시작함", await resultText(stale), /^막힘/.test(await resultText(stale)));
  rec("T-104", "막힌 동작의 result가 ^막힘", await resultText(stale), /^막힘/.test(await resultText(stale)));
  await stale.close();

  // P: one attempt open in two tabs, handed in from the first (T-46 first half)
  const pCtx = await browser.newContext();
  const p1 = await pCtx.newPage();
  await login(p1, "P");
  await p1.goto(contestUrl);
  await expect(p1.getByTestId("start-attempt")).toBeVisible();
  await p1.getByTestId("start-attempt").click();
  await expect(p1.getByTestId("attempt-question")).toHaveCount(5);
  await pickEverywhere(p1, /-나$/);
  const p2 = await pCtx.newPage();
  await p2.goto(`${contestUrl}/attempt`);
  await expect(p2.getByTestId("attempt-question")).toHaveCount(5);
  await p1.getByTestId("submit-answers").click();
  await expect(p1.getByTestId("my-answers-link")).toBeVisible();
  rec("T-104", "기한 안의 제출의 result가 ^제출", await resultText(p1), /^제출/.test(await resultText(p1)));
  await p2.getByTestId("submit-answers").click();
  await expect(p2.getByTestId("result")).toHaveText(/^막힘/);
  rec("T-46", "같은 응시를 탭 2개로 열고 한 탭에서 제출한 뒤 다른 탭의 submit-answers → result가 「막힘」으로 시작함", await resultText(p2), /^막힘/.test(await resultText(p2)));
  await p2.close();

  // T-33: Q starts one minute before the end and hands in one minute after it
  const qCtx = await browser.newContext();
  const q = await qCtx.newPage();
  await login(q, "Q");
  await waitUntil(q, end - 60_000);
  await q.goto(contestUrl);
  await expect(q.getByTestId("start-attempt")).toBeVisible();
  await q.getByTestId("start-attempt").click();
  await expect(q.getByTestId("attempt-question")).toHaveCount(5);
  await pickEverywhere(q, /-나$/);
  await waitUntil(q, end + 5000);

  // T-23: after the end a player who has not started sees no start-attempt
  const rCtx = await browser.newContext();
  const r = await rCtx.newPage();
  await login(r, "R");
  await r.goto(contestUrl);
  await expect(r.getByText("대회가 끝나 응시를 시작할 수 없습니다.")).toBeVisible();
  rec("T-23", "끝난 대회의 화면: 응시자에게 start-attempt가 없음", `start-attempt ${await r.getByTestId("start-attempt").count()}개`, (await r.getByTestId("start-attempt").count()) === 0);
  await rCtx.close();

  await waitUntil(q, end + 60_000);
  await q.getByTestId("submit-answers").click();
  await expect(q.getByTestId("my-answers-link")).toBeVisible();
  rec("T-33", "종료 1분 전에 시작한 응시를 종료 1분 뒤에 화면에서 제출 → result가 「제출」로 시작함(지각 아님)", await resultText(q), /^제출/.test(await resultText(q)));
  await q.getByTestId("my-answers-link").click();
  await expect(q.getByTestId("my-score")).toBeVisible();
  rec("T-33", "그 응시의 my-score가 5(지각이면 0)", await q.getByTestId("my-score").innerText(), (await q.getByTestId("my-score").innerText()) === "5");
  await qCtx.close();

  // T-40: P's answers one minute before and one minute after the reveal time
  await waitUntil(p1, reveal - 60_000);
  await p1.goto(`${contestUrl}/my`);
  await expect(p1.getByTestId("my-answer-row")).toHaveCount(5);
  const rowsText = (await p1.getByTestId("my-answer-row").allInnerTexts()).join(" ");
  const words = ["정답", "오답", "맞음", "틀림", "✓"].filter((w) => rowsText.includes(w));
  rec("T-40", "공개 1분 전의 내 답안: correct-choice 0개이고 my-answer-row 안에 「정답」, 「오답」, 「맞음」, 「틀림」, ✓가 없음", `correct-choice ${await p1.getByTestId("correct-choice").count()}개, 행 안의 낱말: ${words.join(",") || "없음"}`, (await p1.getByTestId("correct-choice").count()) === 0 && words.length === 0);
  await waitUntil(p1, reveal + 60_000);
  await p1.reload();
  await expect(p1.getByTestId("my-answer-row")).toHaveCount(5);
  const perRow = await p1.getByTestId("my-answer-row").evaluateAll((rows) => rows.map((row) => row.querySelectorAll('[data-testid="correct-choice"]').length).join(","));
  rec("T-40", "공개 1분 뒤의 내 답안: 행마다 correct-choice 1개", perRow, perRow === "1,1,1,1,1");
  const shown = (await p1.getByTestId("correct-choice").allInnerTexts()).every((t) => /-나$/.test(t));
  rec("T-40", "correct-choice의 글이 출제자가 정한 정답(n-나)", shown ? "5개 모두 n-나" : "다른 글이 있음", shown);
  await tagCheck(p1, "T-99", "내 답안(공개 뒤)", ["my-answers", "my-score", "my-answer-row", "my-choice", "correct-choice", "leaderboard-link", "logout", "build-sha", "submitter"]);
  await footerCheck(p1, "내 답안(공개 뒤)");
  await pCtx.close();
  await setterCtx.close();
});
