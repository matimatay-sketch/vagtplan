import { defineConfig, devices } from "@playwright/test";
import webpush from "web-push";

// Push keys for the test run only (the receiver is the local mock).
const vapid = webpush.generateVAPIDKeys();

const baseURL = process.env.E2E_BASE_URL ?? "http://localhost:3000";

export default defineConfig({
  testDir: "./e2e",
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [["github"], ["html", { open: "never" }]] : "list",
  use: {
    baseURL,
    locale: "da-DK",
    timezoneId: "Europe/Copenhagen",
    trace: "off",
  },
  projects: [
    {
      name: "desktop",
      use: { ...devices["Desktop Chrome"] },
      // The guide screenshots run only on request (pnpm guides:screenshots).
      testIgnore: process.env.GUIDE_SHOTS
        ? /mobile\.spec\.ts/
        : /mobile\.spec\.ts|guide-screenshots/,
    },
    { name: "mobile", use: { ...devices["Pixel 7"] }, testMatch: /mobile\.spec\.ts/ },
  ],
  webServer: [
    // Stand-in for the Anthropic API (the assistant tests never call the real one).
    {
      command: "node e2e/mock-anthropic.mjs",
      url: "http://127.0.0.1:4545/health",
      reuseExistingServer: !process.env.CI,
    },
    {
      command: process.env.CI ? "pnpm build && pnpm start" : "pnpm dev",
      url: `${baseURL}/login`,
      reuseExistingServer: !process.env.CI,
      timeout: 180_000,
      env: {
        ANTHROPIC_API_KEY: "e2e-test-key",
        ANTHROPIC_BASE_URL: "http://127.0.0.1:4545",
        // The webhook receiver in the mock is on http://127.0.0.1.
        WEBHOOK_ALLOW_INSECURE: "1",
        // Notification e-mails go to the local Mailpit.
        SMTP_URL: "smtp://127.0.0.1:54325",
        EMAIL_FROM: "Turnus <no-reply@turnus.test>",
        NEXT_PUBLIC_VAPID_PUBLIC_KEY: vapid.publicKey,
        VAPID_PRIVATE_KEY: vapid.privateKey,
        VAPID_SUBJECT: "mailto:test@turnus.test",
        // SMS go to the mock's receiver.
        SMS_PROVIDER: "webhook",
        SMS_WEBHOOK_URL: "http://127.0.0.1:4545/__sms",
        // "Beregn km" asks the mock instead of Google.
        ROUTING_PROVIDER: "google",
        GOOGLE_MAPS_API_KEY: "e2e-test-key",
        ROUTING_BASE_URL: "http://127.0.0.1:4545",
      },
    },
  ],
});
