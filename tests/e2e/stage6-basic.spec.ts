// 2026-11-30 19:25 KST
// Stage 6, the basic flow ①~⑥ in one script that finds every element by data-testid only
// (test plan T-10, with T-01~T-06; the contest is 「시험-기본」 of T-54).
//   BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test stage6-basic
// Takes about 4 minutes (waits for the contest to start). Leaves 1 contest whose title starts with "[시험용] ".
// Does not press ai-draft. Accounts: GRADING_SETTER1_PASSWORD, GRADING_PLAYER1_PASSWORD in .env.local (never printed).
import { expect, test } from "@playwright/test";
import { kstInput, login, pickEverywhere, rec, waitUntil } from "./stage6-helpers";

const stamp = new Date(Date.now() + 9 * 3600e3).toISOString().slice(5, 16).replace(/[-:T]/g, "");
const title = `[시험용] 시험-기본-${stamp}`;
const sentence = (i: number) => `기본 흐름 문장 ${i}번은 숫자 ${i + 60}을 담고 있다.`;

test("T-10(T-01~T-06): 표지만으로 대회 개최부터 순위표까지", async ({ browser }) => {
  const setterCtx = await browser.newContext();
  const s = await setterCtx.newPage();
  await login(s, "A");
  await s.getByTestId("contest-new").click();
  await expect(s.getByTestId("contest-title")).toBeVisible();
  const start = kstInput(Date.now() + 120_000);
  await s.getByTestId("contest-title").fill(title);
  await s.getByTestId("contest-starts").fill(start.value);
  await s.getByTestId("contest-ends").fill(kstInput(start.ms + 60 * 60_000).value);
  await s.getByTestId("source-text").fill([1, 2, 3, 4, 5].map(sentence).join("\n"));
  await s.getByTestId("contest-save").click();
  await expect(s.getByTestId("question-save")).toBeVisible();
  rec("T-01", "contest-save 뒤 대회 화면(출제자)으로 감", new URL(s.url()).pathname.replace(/[0-9a-f-]{36}/, "<대회>"), /\/contests\/[0-9a-f-]{36}$/.test(s.url()));
  for (let i = 1; i <= 5; i++) {
    await s.getByTestId("question-body").fill(`${i}번 기본 흐름 문장이 담은 숫자는?`);
    for (let n = 1; n <= 4; n++) await s.getByTestId(`question-choice-${n}`).fill(`${i}-${["가", "나", "다", "라"][n - 1]}`);
    await s.getByTestId("question-correct").fill("2");
    await s.getByTestId("question-criterion").fill(`판단 기준 ${i}`);
    await s.getByTestId("question-evidence").fill(sentence(i));
    await s.getByTestId("question-evidence-source").fill(`기본 흐름 자료 ${i}`);
    await s.getByTestId("question-save").click();
    await expect(s.getByTestId("question-approve")).toHaveCount(1); // the saved draft is the only one that can be approved
    await s.getByTestId("question-approve").click();
    await expect(s.getByTestId("question-approve")).toHaveCount(0);
  }
  rec("T-02", "문항 5개를 저장하고 승인함. 승인한 문항에는 question-approve가 없음", `question-approve ${await s.getByTestId("question-approve").count()}개, result 「${((await s.getByTestId("result").textContent()) ?? "").trim()}」`, ((await s.getByTestId("result").textContent()) ?? "").trim() === "");
  if (Date.now() > start.ms - 5000) throw new Error("준비가 시작 시각까지 끝나지 않았음. 다시 실행함");

  const anonCtx = await browser.newContext();
  const anon = await anonCtx.newPage();
  await anon.goto("/");
  await expect(anon.getByTestId("contest-link").filter({ hasText: title })).toHaveCount(1);
  rec("T-01", "첫 화면에 그 이름의 contest-link가 1개 생김", "1개", true);

  await waitUntil(s, start.ms + 3000);
  const pCtx = await browser.newContext();
  const p = await pCtx.newPage();
  await login(p, "P");
  await p.getByTestId("contest-link").filter({ hasText: title }).click();
  await expect(p.getByTestId("start-attempt")).toBeVisible();
  await p.getByTestId("start-attempt").click();
  await expect(p.getByTestId("attempt-question")).toHaveCount(5);
  const perQuestion = await p.getByTestId("attempt-question").evaluateAll((els) => els.map((e) => e.querySelectorAll('[data-testid="answer-choice"]').length).join(","));
  rec("T-03", "start-attempt 뒤 다른 단추 없이 attempt-question 5개, 문항마다 answer-choice 4개", perQuestion, perQuestion === "4,4,4,4,4");
  await pickEverywhere(p, /-나$/);
  await p.getByTestId("submit-answers").click();
  await expect(p.getByTestId("my-answers-link")).toBeVisible();
  const result = ((await p.getByTestId("result").textContent()) ?? "").trim();
  rec("T-03", "submit-answers 뒤 result가 「제출」로 시작함", result, /^제출/.test(result));
  await p.getByTestId("my-answers-link").click();
  await expect(p.getByTestId("my-score")).toBeVisible();
  const mine = { score: await p.getByTestId("my-score").innerText(), rows: await p.getByTestId("my-answer-row").count(), choices: await p.getByTestId("my-answers").getByTestId("my-choice").count(), correct: await p.getByTestId("correct-choice").count() };
  rec("T-04", "my-answers 안에 my-score(맞힌 수 5), my-answer-row 5개, 행마다 my-choice, 공개 전이라 correct-choice 0개", JSON.stringify(mine), mine.score === "5" && mine.rows === 5 && mine.choices === 5 && mine.correct === 0);
  await p.getByTestId("leaderboard-link").click();
  await expect(p.getByTestId("leaderboard-row")).toHaveCount(1);
  const row = { name: await p.getByTestId("name").innerText(), rank: await p.getByTestId("rank").innerText(), score: await p.getByTestId("score").innerText(), elapsed: await p.getByTestId("elapsed").innerText() };
  rec("T-05", "leaderboard-row 1개. name은 「응시자1」, rank, score, elapsed는 숫자", JSON.stringify(row), row.name === "응시자1" && [row.rank, row.score, row.elapsed].every((x) => /^\d+$/.test(x)));

  await anon.goto("/");
  await anon.getByTestId("contest-link").filter({ hasText: title }).click();
  await expect(anon.getByTestId("leaderboard-link")).toBeVisible();
  await anon.getByTestId("leaderboard-link").click();
  await expect(anon.getByTestId("leaderboard-row")).toHaveCount(1);
  rec("T-06", "쿠키 없는 새 컨텍스트에서 첫 화면의 contest-link와 leaderboard-link를 눌러 leaderboard-row가 보임", "행 1개", true);
  rec("T-10", "T-01~T-06을 스크립트 1개로, getByTestId로 찾은 요소만 눌러 끝까지 감", "끝까지 감", true);
  console.log(`T-54의 대회: ${title}`);
  await pCtx.close(); await anonCtx.close(); await setterCtx.close();
});
