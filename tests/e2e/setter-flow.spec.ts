// Screen flow by data-testid only (test plan T-01, T-02, T-49, T-91~T-94, T-101; T-03~T-06 with RUN_PLAYER=1).
//   BASE_URL=http://localhost:3000 npx playwright test
//   BASE_URL=http://localhost:3000 RUN_PLAYER=1 npx playwright test   (adds the player part, waits ~3 minutes)
// Accounts: GRADING_SETTER1_PASSWORD, GRADING_PLAYER1_PASSWORD in .env.local (never printed).
// Leaves one contest whose title starts with "[시험용] ". On localhost without OPENROUTER_API_KEY, ai-draft must fail
// with 「실패:」 (T-49); this uses 1 of setter1's 20 AI calls for the day.
import { expect, test, type Page } from "@playwright/test";

const ALL = ["login-email", "login-password", "login-submit", "login-github", "logout", "contest-title", "contest-starts",
  "contest-ends", "contest-save", "contest-new", "question-body", "question-choice-1", "question-choice-2", "question-choice-3",
  "question-choice-4", "question-correct", "question-save", "source-text", "source-save", "ai-draft", "question-criterion",
  "question-evidence", "question-evidence-source", "question-approve", "contest-link", "start-attempt", "attempt-question",
  "answer-choice", "leave-count", "submit-answers", "result", "my-answers", "my-score", "my-answer-row", "my-choice",
  "correct-choice", "my-answers-link", "leaderboard-row", "rank", "name", "score", "elapsed", "leaderboard-link", "build-sha",
  "submitter"];

// Same check as the notice's 2.6.11 code: every data-testid on the page must be one of the notice's names.
async function tagCheck(page: Page, mustHave: string[]) {
  // wait until the screen that should hold these tags has rendered (review: checks ran before the screen changed)
  for (const t of mustHave) await expect(page.getByTestId(t).first()).toBeAttached();
  const here = await page.evaluate(() => [...new Set([...document.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid")))]);
  const unknown = here.filter((t) => !ALL.includes(t as string));
  expect(unknown, "notice에 없는 표지").toEqual([]);
  for (const t of mustHave) expect(here, `표지 ${t}`).toContain(t);
}

async function login(page: Page, email: string, password: string | undefined) {
  if (!password) throw new Error("비밀번호 환경 변수가 비어 있음");
  await page.goto("/");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(password);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("logout")).toBeVisible();
}

// datetime-local value in Korean time, minutes from now (rounded up to the next minute).
function kstInput(minutesFromNow: number): { value: string; ms: number } {
  const d = new Date(Date.now() + minutesFromNow * 60_000);
  d.setUTCSeconds(0, 0);
  d.setUTCMinutes(d.getUTCMinutes() + 1);
  return { value: new Date(d.getTime() + 9 * 3600_000).toISOString().slice(0, 16), ms: d.getTime() };
}

const stamp = new Date().toISOString().slice(11, 19).replaceAll(":", "");
const title = `[시험용] 시험-PW-${stamp}`;
const source = Array.from({ length: 5 }, (_, i) => `화면 시험 문장 ${i + 1}번은 숫자 ${i + 21}을 담고 있다.`).join("\n");

test("first screen tags without login (T-91)", async ({ page }) => {
  await page.goto("/");
  await tagCheck(page, ["login-email", "login-password", "login-submit", "login-github", "result", "build-sha", "submitter"]);
  await expect(page.getByTestId("submitter")).toHaveText("9999 신해웅");
});

test("setter: open a contest, save and approve 5 questions; player flow with RUN_PLAYER=1", async ({ page, browser }) => {
  await login(page, "haewoong150+setter1@gmail.com", process.env.GRADING_SETTER1_PASSWORD);
  await tagCheck(page, ["logout", "contest-new", "build-sha", "submitter"]); // T-92

  // T-01
  await page.getByTestId("contest-new").click();
  await expect(page.getByTestId("contest-title")).toBeVisible(); // wait for the new screen before checking tags
  await tagCheck(page, ["contest-title", "contest-starts", "contest-ends", "source-text", "contest-save"]); // T-93
  const start = kstInput(2);
  const end = kstInput(62);
  await page.getByTestId("contest-title").fill(title);
  await page.getByTestId("contest-starts").fill(start.value);
  await page.getByTestId("contest-ends").fill(end.value);
  await page.getByTestId("source-text").fill(source);
  await page.getByTestId("contest-save").click();
  await expect(page).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(title);
  const contestUrl = page.url();

  // T-49 (local, no OpenRouter key): failure is shown and points to the manual fields
  if (/localhost|127\.0\.0\.1/.test(page.url())) {
    await page.getByTestId("ai-draft").click();
    await expect(page.getByTestId("result")).toHaveText(/^실패: .*손으로 문항을 넣을 수 있습니다/);
    await page.waitForTimeout(5000); // F-31: the message must stay on screen
    await expect(page.getByTestId("result")).toHaveText(/^실패: /);
  }

  // T-02 and T-101: fill() into question-correct (text field)
  for (let i = 1; i <= 5; i++) {
    await page.getByTestId("question-body").fill(`${i}번 화면 시험 문장이 담은 숫자는?`);
    for (let n = 1; n <= 4; n++) await page.getByTestId(`question-choice-${n}`).fill(String(i + 18 + n));
    await page.getByTestId("question-correct").fill("2"); // choices are i+19..i+22, so choice 2 is i+20
    await page.getByTestId("question-criterion").fill("");
    await page.getByTestId("question-evidence").fill(`화면 시험 문장 ${i}번은 숫자 ${i + 20}을 담고 있다.`);
    await page.getByTestId("question-evidence-source").fill("화면 시험 자료");
    await page.getByTestId("question-save").click();
    const draft = page.locator("li", { hasText: `${i}번 화면 시험 문장이 담은 숫자는?` });
    await draft.getByTestId("question-approve").click();
    await expect(page.getByTestId("result")).toHaveText("");
  }
  await expect(page.getByRole("heading", { name: "승인한 문항(5개)" })).toBeVisible();
  await expect(page.getByTestId("question-approve")).toHaveCount(0); // T-103: none on approved questions
  await tagCheck(page, ["source-text", "source-save", "ai-draft", "question-body", "question-correct", "question-save", "leaderboard-link"]); // T-94

  // first screen: the new contest's link is there with its name (T-106)
  await page.goto("/");
  await expect(page.getByTestId("contest-link").filter({ hasText: title })).toHaveCount(1);

  if (process.env.RUN_PLAYER !== "1") return;

  // T-03~T-06: wait for the start, then player1 goes through by tags only
  await page.waitForTimeout(Math.max(0, start.ms - Date.now() + 3000));
  const playerCtx = await browser.newContext();
  const player = await playerCtx.newPage();
  await login(player, "haewoong150+player1@gmail.com", process.env.GRADING_PLAYER1_PASSWORD);
  await player.getByTestId("contest-link").filter({ hasText: title }).click();
  await expect(player.getByTestId("start-attempt")).toBeVisible();
  await tagCheck(player, ["start-attempt", "leaderboard-link"]); // T-95
  await player.getByTestId("start-attempt").click();
  await expect(player.getByTestId("attempt-question")).toHaveCount(5);
  await tagCheck(player, ["attempt-question", "answer-choice", "submit-answers", "result"]); // T-97
  for (const q of await player.getByTestId("attempt-question").all()) {
    await expect(q.getByTestId("answer-choice")).toHaveCount(4);
    const n = Number(((await q.locator("legend").textContent()) ?? "").match(/(\d)번/)?.[1]);
    await q.getByTestId("answer-choice").filter({ hasText: new RegExp(`^${n + 20}$`) }).click();
  }
  await player.getByTestId("submit-answers").click();
  await expect(player.getByTestId("result")).toHaveText(/^제출/);
  await expect(player.getByTestId("my-answers-link")).toBeVisible();
  await tagCheck(player, ["my-answers-link", "leaderboard-link"]); // T-98
  await player.getByTestId("my-answers-link").click();
  await expect(player.getByTestId("my-score")).toHaveText("5");
  await expect(player.getByTestId("my-answer-row")).toHaveCount(5);
  await expect(player.getByTestId("correct-choice")).toHaveCount(0); // before the reveal time
  await player.getByTestId("leaderboard-link").click();
  await expect(player.getByTestId("leaderboard-row")).toHaveCount(1);
  await expect(player.getByTestId("rank")).toHaveText(/^\d+$/);
  await playerCtx.close();

  // T-06: no cookies, leaderboard is visible
  const anonCtx = await browser.newContext();
  const anon = await anonCtx.newPage();
  await anon.goto(contestUrl);
  await anon.getByTestId("leaderboard-link").click();
  await expect(anon.getByTestId("leaderboard-row")).toHaveCount(1);
  await anonCtx.close();
});
