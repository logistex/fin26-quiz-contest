// 2026-12-07 14:05 KST
// Test plan T-136: the notice's 2026-12-04 additions to 2.2절 5번 and 2.6.10항.
// After the 5-minute limit a player who comes back to the attempt screen still finds the questions and choices,
// can pick and hand in, gets a result starting with 「지각」 and score 0. In the same run: each draft's body text and
// its question-approve are in the same card (li).
//   EXPECT_TIMEOUT_MS=15000 BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test late-reentry
// Takes about 9 minutes. Leaves 1 contest whose title starts with "[시험용] ". Does not press ai-draft.
// Accounts: GRADING_SETTER1_PASSWORD, GRADING_PLAYER1_PASSWORD in .env.local (never printed).
import { expect, test, type Page } from "@playwright/test";
import { kstInput, login, pickEverywhere, rec, waitUntil } from "./stage6-helpers";

const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 16).replace(/[-:T]/g, "");
const title = `[시험용] 시험-제한시간뒤재진입-${stamp}`;
const source = Array.from({ length: 6 }, (_, i) => `재진입 대회 문장 ${i + 1}번은 숫자 ${i + 61}을 담고 있다.`).join("\n");
const bodyOf = (i: number) => `${i}번 재진입 대회 문장이 담은 숫자는?`;
const resultText = async (page: Page) => ((await page.getByTestId("result").first().textContent()) ?? "").trim();
const clock = (ms: number) => new Date(ms + 9 * 3600e3).toISOString().slice(11, 19);

test("T-136: 제한 시간이 지난 뒤 응시 화면에 다시 들어와 제출함(공고 2.2절 5번), 초안 카드(공고 2.6.10항)", async ({ browser }) => {
  test.setTimeout(16 * 60_000);
  const setterCtx = await browser.newContext();
  const setter = await setterCtx.newPage();
  await login(setter, "A");
  await setter.getByTestId("contest-new").click();
  await expect(setter.getByTestId("contest-title")).toBeVisible();
  const start = kstInput(Date.now() + 150_000);
  const end = start.ms + 10 * 60_000; // still open when the player comes back, so only the 5-minute limit is tested
  await setter.getByTestId("contest-title").fill(title);
  await setter.getByTestId("contest-starts").fill(start.value);
  await setter.getByTestId("contest-ends").fill(kstInput(end).value);
  await setter.getByTestId("source-text").fill(source);
  await setter.getByTestId("contest-save").click();
  await expect(setter).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
  const contestUrl = setter.url();
  console.log(`대회: ${title} (${contestUrl.split("/").pop()}), 시작 ${clock(start.ms)}, 종료 ${clock(end)}(한국 시각)`);
  for (let i = 1; i <= 6; i++) {
    await setter.getByTestId("question-body").fill(bodyOf(i));
    for (let n = 1; n <= 4; n++) await setter.getByTestId(`question-choice-${n}`).fill(`${i}-${["가", "나", "다", "라"][n - 1]}`);
    await setter.getByTestId("question-correct").fill("2");
    await setter.getByTestId("question-criterion").fill("");
    await setter.getByTestId("question-evidence").fill(`재진입 대회 문장 ${i}번은 숫자 ${i + 60}을 담고 있다.`);
    await setter.getByTestId("question-evidence-source").fill("T-136 화면 시험");
    await setter.getByTestId("question-save").click();
    await expect(setter.locator("li", { hasText: bodyOf(i) })).toHaveCount(1);
  }

  // ⑤ notice 2.6.10항 (2026-12-04): body text and question-approve in the same card, no other draft's body in it
  const cards: string[] = [];
  for (let i = 1; i <= 6; i++) {
    const card = setter.locator("li", { hasText: bodyOf(i) });
    const approve = await card.getByTestId("question-approve").count();
    const text = await card.innerText();
    const others = [1, 2, 3, 4, 5, 6].filter((j) => j !== i && text.includes(bodyOf(j))).length;
    cards.push(`${i}번 카드: question-approve ${approve}개, 다른 초안의 본문 ${others}개`);
  }
  const cardsOk = cards.every((c) => c.includes("question-approve 1개, 다른 초안의 본문 0개"));
  rec("T-136 ⑤", "초안 6개마다 본문 글과 question-approve가 같은 li 안에 있고(1개), 그 li에 다른 초안의 본문이 없음", cardsOk ? "6개 카드 모두 question-approve 1개, 다른 초안의 본문 0개" : cards.join("; "), cardsOk);
  for (let i = 1; i <= 5; i++) {
    await setter.locator("li", { hasText: bodyOf(i) }).getByTestId("question-approve").click(); // approve through the card
    await expect(setter.getByTestId("question-approve")).toHaveCount(6 - i);
  }
  if (Date.now() > start.ms - 10_000) throw new Error("준비가 시작 시각까지 끝나지 않았음. 다시 실행함");

  // P starts, sees the attempt screen, leaves it for the first screen
  const pCtx = await browser.newContext();
  const p = await pCtx.newPage();
  await login(p, "P");
  await waitUntil(p, start.ms + 3000);
  await p.goto(contestUrl);
  await expect(p.getByTestId("start-attempt")).toBeVisible();
  await p.getByTestId("start-attempt").click();
  await expect(p.getByTestId("attempt-question")).toHaveCount(5);
  const begun = Date.now(); // the server started the attempt before this moment
  const attemptUrl = p.url();
  console.log(`응시 시작(이 시각 이전에 서버가 시작함): ${clock(begun)}, 응시 화면 ${new URL(attemptUrl).pathname}`);
  await p.goto("/");
  await expect(p.getByTestId("contest-link").first()).toBeVisible();
  console.log(`첫 화면으로 감: ${clock(Date.now())}`);

  // back to the attempt screen 5 min 5 s after the start
  await waitUntil(p, begun + 305_000);
  await p.goto(attemptUrl);
  await p.waitForLoadState("networkidle");
  console.log(`응시 화면에 다시 들어옴: ${clock(Date.now())}(시작 뒤 ${Math.round((Date.now() - begun) / 1000)}초), 주소 ${new URL(p.url()).pathname}`);

  // ① questions and choices are there, choices inside their question
  const perQuestion = await p.getByTestId("attempt-question").evaluateAll((qs) => qs.map((q) => q.querySelectorAll('[data-testid="answer-choice"]').length).join(","));
  const qCount = await p.getByTestId("attempt-question").count();
  const allChoices = await p.getByTestId("answer-choice").count();
  rec("T-136 ①", "다시 들어온 응시 화면에 attempt-question 5개, 문항마다 그 안에 answer-choice 4개(전체 20개)", `attempt-question ${qCount}개, 문항별 answer-choice ${perQuestion || "없음"}, 전체 ${allChoices}개`, qCount === 5 && perQuestion === "4,4,4,4,4" && allChoices === 20);

  // ② choices can be picked
  const lockedBefore = await p.locator('[data-testid="answer-choice"] input[type="radio"]:disabled').count();
  let pickError = "";
  if (qCount === 5) {
    try {
      await pickEverywhere(p, /-나$/);
    } catch (e) {
      pickError = String((e as Error).message).split("\n")[0];
    }
  }
  const checked = await p.locator('[data-testid="answer-choice"] input[type="radio"]:checked').count();
  const afterPick = await resultText(p);
  rec("T-136 ②", "선택지가 잠겨 있지 않고(disabled 0개), 5문항에서 고른 것이 선택됨(checked 5개)", `disabled ${lockedBefore}개, checked ${checked}개${pickError ? `, 오류 ${pickError}` : ""}, 고른 뒤 result 「${afterPick}」`, qCount === 5 && lockedBefore === 0 && checked === 5 && !pickError);

  // ③ submit-answers can be pressed and the result starts with 「지각」
  const submit = p.getByTestId("submit-answers");
  const enabled = (await submit.count()) === 1 && (await submit.isEnabled());
  let after = "";
  if (enabled) {
    await submit.click();
    await expect(p.getByTestId("result")).toHaveText(/^(제출|지각|막힘|실패)/);
    after = await resultText(p);
  }
  rec("T-136 ③", "submit-answers를 누를 수 있고 누르면 result가 「지각」으로 시작함", `submit-answers ${enabled ? "누를 수 있음" : "누를 수 없음"}, result 「${after}」`, enabled && /^지각/.test(after));

  // ④ my-score of that attempt is 0 (all picks were correct, so a missing late rule would give 5)
  await p.goto(`${contestUrl}/my`);
  await expect(p.getByTestId("my-score")).toBeVisible();
  const score = (await p.getByTestId("my-score").innerText()).trim();
  rec("T-136 ④", "내 답안의 my-score가 0(정답을 모두 골랐으므로 지각 판정이 빠지면 5)", score, score === "0");

  await pCtx.close();
  await setterCtx.close();
});
