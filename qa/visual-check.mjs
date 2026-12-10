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

await page.keyboard.press("w");
await page.waitForTimeout(120);
await page.screenshot({ path: "qa/visual-check-serve-spark.png" });
await page.waitForTimeout(2000);
await page.screenshot({ path: "qa/visual-check-rally.png" });

console.log("CONSOLE ISSUES:", JSON.stringify(consoleIssues, null, 2));
await browser.close();
