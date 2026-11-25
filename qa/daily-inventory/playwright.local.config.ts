import { defineConfig } from "@playwright/test";
import { fileURLToPath } from "node:url";
const root = fileURLToPath(new URL("../../", import.meta.url));
export default defineConfig({
  testDir: "../../tests/e2e",
  workers: 1,
  timeout: 90000,
  expect: { timeout: 20000 },
  use: {
    baseURL: "http://127.0.0.1:3001",
    headless: true,
    viewport: { width: 1440, height: 900 },
  },
  reporter: [["list"]],
  webServer: {
    command:
      "node node_modules/next/dist/bin/next dev --hostname 127.0.0.1 --port 3001",
    cwd: root,
    url: "http://127.0.0.1:3001",
    env: { APP_ORIGIN: "http://127.0.0.1:3001", AI_API_KEY: "", AI_MODEL: "" },
    reuseExistingServer: true,
    timeout: 120000,
  },
});
