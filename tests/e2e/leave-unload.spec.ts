// 2026-12-07 22:37 KST
// Test plan T-137 (PRD R-25, notice 2.2절 8번, DESIGN 6.4): leaving the attempt screen means another tab or window.
// Unloading the screen (reload, address navigation, closing the tab) does not raise leave_count; a window blur and a
// hidden document each raise it by 1, and both together by 1.
//   EXPECT_TIMEOUT_MS=15000 BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test leave-unload
//   (other engines: add --browser=webkit or --browser=firefox)
// Takes about 1 minute. Leaves 1 contest whose title starts with "[시험용] " and 1 attempt of 응시자1 (not handed in).
// The contest is made through the DB functions with the setter's own token (the screen is not what is tested here).
// A person's tab switch cannot be driven by Playwright (the page is never really hidden), so the hidden document is
// imitated: document.visibilityState is overridden and visibilitychange is dispatched. Does not press ai-draft.
// Accounts: GRADING_SETTER1_PASSWORD, GRADING_PLAYER1_PASSWORD in .env.local (never printed).
import { expect, test, type Page } from "@playwright/test";
import { accessToken, login, rec, rpc, waitUntil } from "./stage6-helpers";

const kst = (ms: number) => new Date(ms + 9 * 3600e3).toISOString().slice(0, 19);
const stamp = kst(Date.now()).slice(5, 16).replace(/[-:T]/g, "");
const title = `[시험용] 시험-이탈과새로고침-${stamp}`;
const sentences = Array.from({ length: 5 }, (_, i) => `이탈 시험 문장 ${i + 1}번은 숫자 ${i + 301}을 담고 있다.`);

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((h) => {
    if (h) Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
    else delete (document as unknown as Record<string, unknown>).visibilityState;
    document.dispatchEvent(new Event("visibilitychange"));
  }, hidden);
const fire = (page: Page, type: "blur" | "focus") => page.evaluate((t) => { window.dispatchEvent(new Event(t)); }, type);

test("T-137: 새로 고침, 주소 이동, 탭 닫기는 이탈로 세지 않고 blur와 hidden은 1씩 셈(공고 2.2절 8번)", async ({ browser }) => {
  test.setTimeout(5 * 60_000);
  const engine = browser.browserType().name();
  const setterCtx = await browser.newContext();
  const setter = await setterCtx.newPage();
  await login(setter, "A");
  const tokenA = await accessToken(setterCtx);
  const start = Math.ceil((Date.now() + 30_000) / 1000) * 1000;
  const made = await rpc("qz_create_contest", { p_title: title, p_starts_at: kst(start), p_ends_at: kst(start + 10 * 60_000), p_source: sentences.join("\n") }, tokenA);
  const contestId = made.body as string;
  expect(made.status, "대회를 만듦").toBe(200);
  for (let i = 1; i <= 5; i++) {
    const saved = await rpc("qz_save_question", { p_contest_id: contestId, p_question_id: null, p_body: `${i}번 이탈 시험 문장이 담은 숫자는?`, p_choices: [`${i}-가`, `${i}-나`, `${i}-다`, `${i}-라`], p_correct: 2, p_criterion: "", p_evidence: sentences[i - 1], p_evidence_source: "T-137 화면 시험", p_origin: "manual" }, tokenA);
    const approved = await rpc("qz_approve_question", { p_question_id: saved.body }, tokenA);
    expect(approved.status, `${i}번 문항을 승인함`).toBeLessThan(300);
  }
  console.log(`${engine} 대회: ${title} (${contestId}), 시작 ${kst(start).slice(11)}(한국 시각), 승인 5개`);

  const pCtx = await browser.newContext();
  const p = await pCtx.newPage();
  await login(p, "P");
  const tokenP = await accessToken(pCtx);
  await waitUntil(p, start + 2000);
  await p.goto(`/contests/${contestId}`);
  await p.getByTestId("start-attempt").click();
  await expect(p.getByTestId("attempt-question")).toHaveCount(5);
  const attemptPath = new URL(p.url()).pathname;

  // leave_count as the DB has it, read with the player's own token (no page is opened for it, so no focus moves)
  const count = async () => Number(((await rpc("qz_get_attempt", { p_contest_id: contestId }, tokenP)).body as { leave_count: number }).leave_count);
  // After an action that must not count: wait for a keepalive request to land, then read.
  const settled = async () => { await p.waitForTimeout(3000); return count(); };
  // After an action that must count: wait until the number moves (5 s at most), then 1.2 s for the server's 1 s dedupe.
  const moved = async (from: number) => {
    for (const end = Date.now() + 5000; Date.now() < end && (await count()) === from; ) await p.waitForTimeout(200);
    await p.waitForTimeout(1200);
    return count();
  };
  const shown = async () => ((await p.locator(".attempt-bar .meta").innerText()).match(/(\d+)번 벗어났습니다/) ?? [])[1] ?? "없음";

  const c0 = await settled();
  rec("T-137 ①", `${engine}: 응시를 시작한 직후 leave_count 0`, String(c0), c0 === 0);

  await p.reload();
  await expect(p.getByTestId("attempt-question")).toHaveCount(5);
  const c1 = await settled();
  rec("T-137 ②", `${engine}: 새로 고침(page.reload) 뒤 leave_count가 그대로`, `${c0} → ${c1}`, c1 === c0);

  await p.goto("/");
  await expect(p.getByTestId("contest-link").first()).toBeVisible();
  const c2 = await settled();
  await p.goto(attemptPath);
  await expect(p.getByTestId("attempt-question")).toHaveCount(5);
  const c3 = await settled();
  rec("T-137 ③", `${engine}: 주소로 첫 화면에 갔다가(page.goto) 응시 화면에 다시 들어온 뒤 leave_count가 그대로`, `${c1} → ${c2} → ${c3}`, c2 === c1 && c3 === c1);

  const focused = await p.evaluate(() => document.hasFocus());
  await fire(p, "blur");
  const c4 = await moved(c3);
  await fire(p, "focus");
  rec("T-137 ④", `${engine}: window의 blur 1번에 leave_count가 1 늚`, `${c3} → ${c4}(document.hasFocus() ${focused})`, c4 === c3 + 1);

  await setHidden(p, true);
  const c5 = await moved(c4);
  await setHidden(p, false);
  rec("T-137 ⑤", `${engine}: document가 hidden이 되면(흉내) leave_count가 1 늚`, `${c4} → ${c5}`, c5 === c4 + 1);

  await setHidden(p, true);
  await fire(p, "blur");
  const c6 = await moved(c5);
  await setHidden(p, false);
  await fire(p, "focus");
  rec("T-137 ⑥", `${engine}: hidden(흉내)과 blur가 함께 오면 leave_count가 1만 늚`, `${c5} → ${c6}`, c6 === c5 + 1);

  await p.reload();
  await expect(p.getByTestId("attempt-question")).toHaveCount(5);
  const c7 = await settled();
  const text = await shown();
  rec("T-137 ⑦", `${engine}: 이탈을 센 뒤의 새로 고침에도 leave_count가 그대로이고 응시 화면의 글이 같은 수`, `${c6} → ${c7}, 응시 화면 「${text}번 벗어났습니다」`, c7 === c6 && text === String(c7));

  await p.close({ runBeforeUnload: true });
  await setter.waitForTimeout(3000);
  const c8 = await count();
  await setter.goto(`/contests/${contestId}`);
  await expect(setter.getByTestId("leave-count")).toHaveCount(1);
  const listed = (await setter.getByTestId("leave-count").innerText()).trim();
  rec("T-137 ⑧", `${engine}: 응시 화면의 탭을 닫은 뒤 leave_count가 그대로이고 출제자의 leave-count가 같은 수`, `${c7} → ${c8}, 출제자 화면 ${listed}`, c8 === c7 && listed === String(c8));

  await pCtx.close();
  await setterCtx.close();
});
