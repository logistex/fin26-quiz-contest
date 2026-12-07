// 2026-11-30 19:25 KST
// Stage 6, the role screen with test account N2, which has no profile (test plan T-72, T-13).
//   BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test stage6-role
// T-72 (three display names the app must refuse) can be repeated. The last step of T-13 gives N2 the role 응시자
// for good, so it runs only with RUN_ROLE_ONCE=1 and only once: after it N2 cannot be used for T-72 again.
// The role screen has none of the notice's tags except `result`, so its fields are found by their labels.
// Account: TEST_N2_PASSWORD in .env.local (never printed).
// 2026-11-30: RUN_ROLE_ONCE=1 was run once against the remote DB (review log O-72의 결과), so N2 now has the role
// 응시자 there and this test can no longer run against the remote DB: N2 is sent to "/" instead of "/role".
// It still runs against a fresh local database.
import { expect, test } from "@playwright/test";
import { login, rec, skipLine } from "./stage6-helpers";

test("T-13, T-72: 역할을 정하기 전의 계정과 거절되는 표시 이름", async ({ page }) => {
  await login(page, "N2");
  await expect(page.getByRole("button", { name: "역할 정하기" })).toBeVisible();
  rec("T-13", "프로필이 없는 계정은 첫 로그인 뒤 /role로 보내짐", new URL(page.url()).pathname, new URL(page.url()).pathname === "/role");
  await page.goto("/");
  await expect(page.getByRole("button", { name: "역할 정하기" })).toBeVisible();
  rec("T-13", "역할을 정하기 전에 첫 화면(/)을 열면 /role로 보내짐", new URL(page.url()).pathname, new URL(page.url()).pathname === "/role");
  const hint = await page.getByText("실명을 쓰지 않습니다").count();
  rec("T-13", "표시 이름 칸에 「실명을 쓰지 않음」 안내가 있음", `안내 ${hint}개`, hint === 1);

  const name = page.getByLabel("표시 이름");
  for (const [label, value] of [["이메일 꼴(a@b.com)", "a@b.com"], ["공백 3개", "   "], ["31자", "가".repeat(31)]] as const) {
    await page.getByLabel(/응시자:/).check();
    await name.fill(value);
    if ((await name.inputValue()) !== value) { // never send a value the field has changed: it could be accepted
      skipLine("T-72", `표시 이름 ${label} → 「막힘」`, `입력 칸이 값을 바꿈(길이 ${(await name.inputValue()).length}). 보내지 않음. DB의 거절은 T-126(직접 요청)으로 확인함`);
      continue;
    }
    await page.getByRole("button", { name: "역할 정하기" }).click();
    await expect(page.getByTestId("result")).toHaveText(/^막힘/);
    const text = ((await page.getByTestId("result").textContent()) ?? "").trim();
    rec("T-72", `표시 이름 ${label} → 「막힘」이고 /role에 그대로 있음`, `${text} (${new URL(page.url()).pathname})`, /^막힘/.test(text) && new URL(page.url()).pathname === "/role");
    await page.reload(); // clear the message before the next name
    await expect(page.getByRole("button", { name: "역할 정하기" })).toBeVisible();
  }

  if (process.env.RUN_ROLE_ONCE !== "1") {
    skipLine("T-13", "응시자, 표시 이름 「시험응시자」로 정하면 첫 화면으로 가고 프로필이 1개 생김", "RUN_ROLE_ONCE=1일 때만 실행함(되돌릴 수 없음: 그 뒤 N2로 T-72를 다시 실행할 수 없음)");
    return;
  }
  await page.getByLabel(/응시자:/).check();
  await name.fill("시험응시자");
  await page.getByRole("button", { name: "역할 정하기" }).click();
  // `logout` is on /role too (review log F-33), so wait for the move to the first screen, not for `logout`
  await page.waitForURL((u) => u.pathname === "/");
  await expect(page.getByTestId("contest-link").or(page.getByText("아직 대회가 없습니다.")).first()).toBeVisible();
  const line = (await page.locator("p.actions").first().innerText()).replace(/\s+/g, " ");
  rec("T-13", "응시자, 표시 이름 「시험응시자」로 정한 뒤 첫 화면에 「시험응시자(응시자)」가 보임", `${new URL(page.url()).pathname} ${line.slice(0, 30)}`, new URL(page.url()).pathname === "/" && line.includes("시험응시자(응시자)"));
});
