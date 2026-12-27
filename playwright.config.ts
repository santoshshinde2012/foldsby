import { defineConfig } from "@playwright/test";

// No server, mock provider, test host permissions or account configuration.
// Load exactly the bundle distributed for the standalone extension.
export default defineConfig({
  testDir: "./e2e",
  workers: 1,
  reporter: "list",
});
