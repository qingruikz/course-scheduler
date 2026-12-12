import { defineConfig } from "@playwright/test";

const baseURL = "http://127.0.0.1:43988/course-scheduler/";
export default defineConfig({
  testDir: "tests/e2e",
  outputDir: "node_modules/.tmp/course-scheduler-e2e",
  fullyParallel: true,
  workers: 2,
  timeout: 90000,
  use: { actionTimeout: 15000,
    userAgent: "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/134.0.0.0 Safari/537.36",
    baseURL, channel: "chrome", timezoneId: "Asia/Tokyo", screenshot:"only-on-failure" },
  webServer: {
    command: "pnpm preview --host 127.0.0.1 --port 43988 --strictPort",
    url: baseURL,
    timeout: 120000,
  },
});
