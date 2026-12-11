import { defineConfig } from "@playwright/test";

// Run against the Docker Compose stack (Nginx on :8080) by default.
export default defineConfig({
  testDir: "./tests",
  // The E2E specs share one disposable database. Admin specs create, publish and
  // remove fixture records that would otherwise change catalog counts in parallel
  // read-only specs, so CI runs in deterministic file order with one worker.
  workers: process.env.CI ? 1 : undefined,
  // CI should report the first failure instead of replaying the same failing spec.
  retries: 0,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: process.env.E2E_BASE_URL ?? "http://localhost:8080",
    // Optional: drive an installed browser ("chrome", "msedge") when the bundled Chromium cannot be
    // downloaded (e.g. the Playwright CDN is geo-blocked). Unset = Playwright's own Chromium.
    channel: process.env.E2E_BROWSER_CHANNEL || undefined,
    // A Playwright trace records Cookie/Set-Cookie headers (live sessionid and csrftoken values), typed OTP
    // codes, phone numbers, delivery details and screenshots, and none of that can be redacted. Keep traces
    // for local debugging only (e2e/test-results is gitignored); CI must never create, retain or upload them.
    trace: process.env.CI ? "off" : "retain-on-failure",
    screenshot: "off",
    video: "off",
  },
});
