import { defineConfig, devices } from "@playwright/test";

const port = 4173;

// The real server with the built app: run "npm run build -w @knitlog/web" first.
export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  timeout: 30_000,
  reporter: process.env.CI ? [["list"], ["html", { open: "never" }]] : "list",
  use: { baseURL: `http://localhost:${port}`, screenshot: "only-on-failure" },
  projects: [{ name: "phone", use: { ...devices["Pixel 7"], viewport: { width: 390, height: 844 } } }],
  webServer: {
    command: 'KNITLOG_DATA="$(mktemp -d)" node ../api/src/main.ts',
    env: { PORT: String(port) },
    url: `http://localhost:${port}/api/health`,
  },
});
