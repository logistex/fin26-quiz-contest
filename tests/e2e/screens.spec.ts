// 2026-11-30 16:08 KST
// Screen captures for the professor's review and the screen-quality checks (test plan T-108~T-116,
// review 검토_261129_05.md 3장). Opens each screen in turn, measures what a script can measure, saves a
// full-page screenshot, and writes SCREEN_DIR/quality.json.
//   BASE_URL=http://localhost:3000 npx playwright test screens                 (all screens, needs .env.local)
//   BASE_URL=https://fin26-quiz-contest.vercel.app SCREENS_PUBLIC_ONLY=1 npx playwright test screens
// Screenshots are taken only when no email or password is on screen. ai-draft is never pressed.
// Creates one contest whose title starts with "[시험용] " and waits about 2 minutes for it to start.
import fs from "node:fs";
import path from "node:path";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

const OUT = process.env.SCREEN_DIR ?? "screens-out";
const PUBLIC_ONLY = process.env.SCREENS_PUBLIC_ONLY === "1";
const NOTICE = ["login-email", "login-password", "login-submit", "login-github", "logout", "contest-title", "contest-starts",
  "contest-ends", "contest-save", "contest-new", "question-body", "question-choice-1", "question-choice-2", "question-choice-3",
  "question-choice-4", "question-correct", "question-save", "source-text", "source-save", "ai-draft", "question-criterion",
  "question-evidence", "question-evidence-source", "question-approve", "contest-link", "start-attempt", "attempt-question",
  "answer-choice", "leave-count", "submit-answers", "result", "my-answers", "my-score", "my-answer-row", "my-choice",
  "correct-choice", "my-answers-link", "leaderboard-row", "rank", "name", "score", "elapsed", "leaderboard-link", "build-sha",
  "submitter"];
// DESIGN 8.3: palette (bright blue, 2026-11-30): background, surface, input face, text, muted text, border,
// divider, accent, error, success, the primary hover and transparent
const PALETTE = ["rgb(242, 244, 246)", "rgb(255, 255, 255)", "rgb(251, 252, 253)", "rgb(25, 31, 40)", "rgb(78, 89, 104)",
  "rgb(137, 147, 159)", "rgb(229, 232, 235)", "rgb(27, 100, 218)", "rgb(185, 28, 28)", "rgb(21, 128, 61)", "rgb(21, 84, 189)",
  "rgba(0, 0, 0, 0)"];

type Row = Record<string, string | number | boolean>;
const rows: Row[] = [];
const titles = new Map<string, string>();

async function measure(page: Page, name: string, mustHave: string[]) {
  for (const t of mustHave) await expect(page.getByTestId(t).first()).toBeAttached();
  const m = await page.evaluate(({ notice, palette }) => {
    const all = [...document.querySelectorAll<HTMLElement>("body *")].filter((e) => e.offsetParent !== null || e.tagName === "BODY");
    const colors = new Set<string>();
    const radii = new Set<string>();
    for (const e of all) {
      const s = getComputedStyle(e);
      colors.add(s.color); colors.add(s.backgroundColor);
      if (s.borderTopStyle !== "none" && parseFloat(s.borderTopWidth) > 0) colors.add(s.borderTopColor);
      // a radio is round by convention: its 50% is the only value allowed outside the 12px/20px steps (DESIGN 8.4)
      const roundRadio = e instanceof HTMLInputElement && e.type === "radio" && s.borderTopLeftRadius === "50%";
      if (!roundRadio && ["BUTTON", "INPUT", "TEXTAREA", "FIELDSET", "LABEL", "SECTION", "FORM", "DIV", "P", "A"].includes(e.tagName)) radii.add(s.borderTopLeftRadius);
    }
    const here = [...new Set([...document.querySelectorAll("[data-testid]")].map((e) => e.getAttribute("data-testid") as string))];
    const buttons = [...document.querySelectorAll<HTMLElement>("button, .btn, .btn-primary")].filter((e) => e.offsetParent !== null);
    const defaultLook = buttons.filter((b) => getComputedStyle(b).borderTopLeftRadius === "0px" || b.getBoundingClientRect().height < 24).length;
    return {
      primary: document.querySelectorAll(".btn-primary").length,
      font: getComputedStyle(document.body).fontFamily.split(",")[0].replaceAll('"', ""),
      offPalette: [...colors].filter((c) => !palette.includes(c)),
      radii: [...radii].filter((r) => !["0px", "12px", "20px"].includes(r)),
      unknownTags: here.filter((t) => !notice.includes(t)),
      defaultLookButtons: defaultLook,
      title: document.title,
      statusRole: document.querySelector('[data-testid="result"]')?.getAttribute("role") ?? "(result 없음)",
    };
  }, { notice: NOTICE, palette: PALETTE });
  const axe = await new AxeBuilder({ page }).withRules(["color-contrast", "label", "button-name", "link-name", "document-title", "html-has-lang"]).analyze();
  // keyboard: Tab through up to 30 stops; every focused element must show an outline
  let focusMissing = 0;
  await page.locator("body").click({ position: { x: 1, y: 1 } });
  for (let i = 0; i < 30; i++) {
    await page.keyboard.press("Tab");
    const ok = await page.evaluate(() => {
      const a = document.activeElement as HTMLElement | null;
      if (!a || a === document.body) return true;
      const s = getComputedStyle(a);
      return s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2;
    });
    if (!ok) focusMissing++;
  }
  await page.setViewportSize({ width: 320, height: 800 });
  const scrollW = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.setViewportSize({ width: 1280, height: 900 });
  const hasSecret = await page.evaluate(() => [...document.querySelectorAll<HTMLInputElement>("input")].some((i) => (i.type === "password" || i.type === "email") && i.value !== ""));
  if (!hasSecret) {
    fs.mkdirSync(OUT, { recursive: true });
    await page.screenshot({ path: path.join(OUT, `${name}.png`), fullPage: true });
  }
  titles.set(name, m.title);
  rows.push({
    screen: name,
    "T-108 주된 단추": m.primary, "T-109 글꼴": m.font, "T-109 팔레트 밖의 색": m.offPalette.join(" ") || "0",
    "T-110 정한 값 밖의 모서리": m.radii.join(" ") || "0", "T-111 기본 모양 단추": m.defaultLookButtons,
    "T-112 탭 제목": m.title, "T-113 result의 role": m.statusRole,
    "T-114 axe 위반": axe.violations.map((v) => `${v.id}(${v.nodes.length})`).join(" ") || "0",
    "T-115 포커스 표시가 없는 칸": focusMissing, "T-116 폭 320의 scrollWidth": scrollW,
    "표지 ② 공고에 없는 이름": m.unknownTags.join(" ") || "0", 캡처: hasSecret ? "건너뜀(값이 든 칸)" : `${name}.png`,
  });
}

async function login(page: Page, email: string, envName: string) {
  const pw = process.env[envName];
  if (!pw) throw new Error(`${envName}이 비어 있음`);
  await page.goto("/");
  await page.getByTestId("login-email").fill(email);
  await page.getByTestId("login-password").fill(pw);
  await page.getByTestId("login-submit").click();
  await expect(page.getByTestId("login-email")).toHaveCount(0); // the form is gone before any capture
}

const kst = (ms: number) => { const d = new Date(ms); d.setUTCSeconds(0, 0); d.setUTCMinutes(d.getUTCMinutes() + 1); return { value: new Date(d.getTime() + 9 * 3600e3).toISOString().slice(0, 16), ms: d.getTime() }; };

test("screens and screen quality", async ({ browser }) => {
  test.setTimeout(10 * 60_000);
  const anonCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const anon = await anonCtx.newPage();
  await anon.goto("/");
  await measure(anon, "01-첫화면-로그인전", ["login-email", "login-submit", "build-sha", "submitter"]);
  let contestPath = await anon.getByTestId("contest-link").first().getAttribute("href");

  if (!PUBLIC_ONLY) {
    // role screen: test account N1 has no profile (nothing is submitted)
    const nCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const n = await nCtx.newPage();
    await login(n, "qz-test-n1@example.com", "TEST_N1_PASSWORD");
    await expect(n).toHaveURL(/\/role$/);
    await measure(n, "02-역할선택", ["result"]);
    await nCtx.close();

    const sCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const s = await sCtx.newPage();
    await login(s, "haewoong150+setter1@gmail.com", "GRADING_SETTER1_PASSWORD");
    await measure(s, "03-첫화면-출제자", ["logout", "contest-new"]);
    await s.getByTestId("contest-new").click();
    await expect(s.getByTestId("contest-title")).toBeVisible();
    await measure(s, "04-대회개최", ["contest-title", "contest-starts", "contest-ends", "source-text", "contest-save"]);
    const start = kst(Date.now() + 90_000);
    const end = kst(start.ms + 60 * 60_000 - 60_000);
    const title = `[시험용] 시험-화면-${new Date().toISOString().slice(11, 16).replace(":", "")}`;
    await s.getByTestId("contest-title").fill(title);
    await s.getByTestId("contest-starts").fill(start.value);
    await s.getByTestId("contest-ends").fill(end.value);
    await s.getByTestId("source-text").fill(Array.from({ length: 6 }, (_, i) => `화면 캡처 문장 ${i + 1}번은 숫자 ${i + 31}을 담고 있다.`).join("\n"));
    await s.getByTestId("contest-save").click();
    await expect(s).toHaveURL(/\/contests\/[0-9a-f-]{36}$/);
    contestPath = new URL(s.url()).pathname;
    for (let i = 1; i <= 6; i++) {
      await s.getByTestId("question-body").fill(`${i}번 캡처 문장이 담은 숫자는?`);
      for (let k = 1; k <= 4; k++) await s.getByTestId(`question-choice-${k}`).fill(String(i + 28 + k));
      await s.getByTestId("question-correct").fill("2");
      await s.getByTestId("question-evidence").fill(`화면 캡처 문장 ${i}번은 숫자 ${i + 30}을 담고 있다.`);
      await s.getByTestId("question-evidence-source").fill("화면 캡처 자료");
      await s.getByTestId("question-save").click();
      await expect(s.locator("li", { hasText: `${i}번 캡처 문장이 담은 숫자는?` })).toHaveCount(1);
      if (i <= 5) await s.locator("li", { hasText: `${i}번 캡처 문장이 담은 숫자는?` }).getByTestId("question-approve").click();
    }
    await expect(s.getByRole("heading", { name: "승인한 문항(5개)" })).toBeVisible();
    await measure(s, "05-대회화면-출제자", ["source-text", "question-save", "question-approve", "leaderboard-link"]);

    await s.waitForTimeout(Math.max(0, start.ms - Date.now() + 3000));
    const pCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const p = await pCtx.newPage();
    await login(p, "haewoong150+player1@gmail.com", "GRADING_PLAYER1_PASSWORD");
    await p.goto(contestPath);
    await expect(p.getByTestId("start-attempt")).toBeVisible();
    await measure(p, "06-대회화면-응시자", ["start-attempt", "leaderboard-link"]);
    await p.getByTestId("start-attempt").click();
    await expect(p.getByTestId("attempt-question")).toHaveCount(5);
    const qs = await p.getByTestId("attempt-question").all();
    for (const q of qs.slice(0, 3)) {
      const n = Number(((await q.locator("legend").textContent()) ?? "").match(/(\d)번/)?.[1]);
      await q.getByTestId("answer-choice").filter({ hasText: new RegExp(`^${n + 30}$`) }).click();
    }
    await measure(p, "07-응시화면", ["attempt-question", "answer-choice", "submit-answers"]);
    await p.getByTestId("submit-answers").click();
    await expect(p.getByTestId("my-answers-link")).toBeVisible();
    await p.getByTestId("my-answers-link").click();
    await expect(p.getByTestId("my-score")).toBeVisible();
    await measure(p, "08-내답안", ["my-answers", "my-score", "my-answer-row"]);
    await p.getByTestId("leaderboard-link").click();
    await expect(p.getByTestId("leaderboard-row")).toHaveCount(1);
    await measure(p, "09-순위표", ["leaderboard-row", "rank", "name", "score", "elapsed"]);
    // after submitting, the setter's list shows the attempt with leave-count
    await s.reload();
    await expect(s.getByTestId("leave-count")).toHaveCount(1);
    await measure(s, "10-대회화면-출제자-응시목록", ["leave-count"]);
    await pCtx.close();
    await sCtx.close();
  }

  await anon.goto(contestPath as string);
  await measure(anon, "11-대회화면-외부인", ["leaderboard-link"]);
  await anon.goto(`${contestPath}/leaderboard`);
  await measure(anon, "12-순위표-외부인", ["build-sha"]);
  await anonCtx.close();

  const distinct = new Set([...titles.values()]).size;
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, "quality.json"), JSON.stringify({ base: process.env.BASE_URL, rows, distinctTitles: distinct }, null, 2));
  for (const r of rows) console.log(JSON.stringify(r));
  console.log(`T-112 서로 다른 탭 제목: ${distinct}개 / 화면 ${titles.size}개`);
});
