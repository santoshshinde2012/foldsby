import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const runner = "node_modules/@playwright/test/cli.js";
const version = require("@playwright/test/package.json").version;
const image =
  process.env.FOLDSBY_TEST_IMAGE || "mcr.microsoft.com/playwright:v" + version + "-noble";
const portable = process.argv.includes("--portable");
// Only Linux Chromium admits the fixture's per-profile optional host grants
// and UI language switch. Never modify a user's Chrome preferences.
const linux = String.raw`save\.spec\.ts|locales\.spec\.ts|@linux-profile`;

function run(command, args) {
  const result = spawnSync(command, args, { stdio: "inherit" });
  if (result.error) throw result.error;
  if (result.status !== 0) process.exit(result.status ?? 1);
}

const native = process.argv.includes("--native");
const split = process.platform !== "linux" || portable;
if (!native)
  run(process.execPath, [
    runner,
    "test",
    "--workers=2",
    "--timeout=45000",
    ...(split ? ["--grep-invert", linux] : []),
  ]);

if (native || (split && !portable)) {
  const mounts = [
    "dist",
    "node_modules",
    "package.json",
    ...(native ? ["scripts"] : ["e2e", "icons", "playwright.config.ts"]),
  ];
  const command = native
    ? ["xvfb-run", "-a", "-s", "-screen 0 1440x950x24", "node", "scripts/native-search.mjs"]
    : [
        "node",
        runner,
        "test",
        "--grep",
        linux,
        "--workers=2",
        "--timeout=105000",
        "--output=/tmp/results",
      ];
  console.log("Running Chromium profile tests offline with", image);
  run("docker", [
    "run",
    "--pull=never",
    ...(native ? ["--init"] : []),
    "--rm",
    "--network=none",
    "--shm-size=512m",
    ...mounts.flatMap((path) => ["--volume", resolve(path) + ":/suite/" + path + ":ro"]),
    "--workdir",
    "/suite",
    image,
    "sh",
    "-ec",
    'for chrome in /ms-playwright/chromium-*/chrome-linux64/chrome; do test -x "$chrome"; export FOLDSBY_TEST_CHROMIUM="$chrome"; break; done; exec "$@"',
    "playwright",
    ...command,
  ]);
}
