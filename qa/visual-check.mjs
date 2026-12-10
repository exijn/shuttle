import { chromium } from "@playwright/test";

const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });
const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
const consoleIssues = [];
page.on("console", (msg) => {
  if (msg.type() === "error" || msg.type() === "warning") consoleIssues.push(`[${msg.type()}] ${msg.text()}`);
});
page.on("pageerror", (err) => consoleIssues.push(`[pageerror] ${err.message}`));
page.on("requestfailed", (req) => {
  if (!req.url().includes("favicon")) consoleIssues.push(`[requestfailed] ${req.url()} — ${req.failure()?.errorText}`);
});

await page.goto("http://localhost:5173/?debug");
await page.getByTestId("cpu-practice-btn").click();
await page.waitForTimeout(11000);
await page.evaluate(() => {
  window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
  window.__qa.setLoadout("away", ["timeStop", "greatWall"]);
  window.__qa.forceSkill("home", "dragonDescent");
});
let prevMs = 0;
for (const ms of [1000, 1800, 2400, 2900]) {
  await page.waitForTimeout(ms - prevMs);
  prevMs = ms;
  await page.screenshot({ path: `qa/visual-check-dragon-${ms}.png` });
}

console.log("CONSOLE ISSUES:", JSON.stringify(consoleIssues, null, 2));
await browser.close();
