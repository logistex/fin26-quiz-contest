// `result` on the contest screen (review log F-30, F-31). No login needed: the one-time cookie the server
// would write after a failed action is put into the browser directly.
//   BASE_URL=https://fin26-quiz-contest.vercel.app npx playwright test result-message
// ① the message is shown and is still there 5 seconds later ② a reload shows nothing ④ ?r= adds nothing.
// ③ (blank after a later successful action) needs a login and is in setter-flow.spec.ts.
import { expect, test } from "@playwright/test";

test("result message stays, is gone after reload, and cannot come from the address", async ({ page, context, baseURL }) => {
  await page.goto("/");
  const link = page.getByTestId("contest-link").first();
  await expect(link).toBeVisible();
  const path = new URL((await link.getAttribute("href")) as string, baseURL).pathname; // /contests/<id>
  const host = new URL(baseURL as string).hostname;

  // ④ text in the address is not shown
  await page.goto(`${path}?r=${encodeURIComponent("막힘: 주소로 넣은 글")}`);
  await expect(page.getByTestId("result")).toHaveText("");

  // ① shown and still there after 5 seconds
  await context.addCookies([{
    name: "qz_result", value: encodeURIComponent("막힘: 시험용 안내"), domain: host, path,
    httpOnly: true, secure: (baseURL as string).startsWith("https"), sameSite: "Lax",
  }]);
  await page.goto(path);
  await expect(page.getByTestId("result")).toHaveText("막힘: 시험용 안내");
  await page.waitForTimeout(5000);
  await expect(page.getByTestId("result")).toHaveText("막힘: 시험용 안내");

  // ② a reload shows nothing (the screen cleared the cookie in the background)
  await page.reload();
  await expect(page.getByTestId("result")).toHaveText("");
});
