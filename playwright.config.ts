// 2026-11-30 15:39 KST
// Playwright for the screen flow tests (test plan 2장, 8장). Base URL from BASE_URL.
// Passwords come from .env.local; traces, screenshots and videos are off so no value is recorded.
import { defineConfig } from "@playwright/test";

try {
  process.loadEnvFile(".env.local");
} catch {
  // no .env.local: tests that need accounts are skipped
}

export default defineConfig({
  testDir: "tests/e2e",
  timeout: 8 * 60_000,
  // how long an expect() waits; a deployed app can answer slower than a local one (EXPECT_TIMEOUT_MS=15000)
  expect: { timeout: Number(process.env.EXPECT_TIMEOUT_MS ?? 5000) },
  reporter: [["list"]],
  use: {
    baseURL: process.env.BASE_URL ?? "http://localhost:3000",
    timezoneId: "UTC", // the browser's time zone must not matter (test plan 1.2절)
    trace: "off",
    screenshot: "off",
    video: "off",
  },
});
