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
await page.waitForTimeout(1500);
await page.screenshot({ path: "qa/visual-check-lobby.png" });

await page.getByTestId("cpu-practice-btn").click();
await page.waitForTimeout(11000);
await page.screenshot({ path: "qa/visual-check-ready.png" });

// 서브 — 전신 애니메이션이 확실히 보이도록 여러 프레임을 연속으로 찍는다.
await page.keyboard.press("w");
for (let i = 0; i < 6; i++) {
  await page.waitForTimeout(150);
  await page.screenshot({ path: `qa/visual-check-serve-${i}.png` });
}

await page.waitForTimeout(1000);
await page.screenshot({ path: "qa/visual-check-rally.png" });

// 점프 스매시 시도
await page.keyboard.down("Space");
await page.keyboard.press("a");
await page.waitForTimeout(200);
await page.screenshot({ path: "qa/visual-check-jumpsmash.png" });
await page.keyboard.up("Space");

console.log("CONSOLE ISSUES:", JSON.stringify(consoleIssues, null, 2));
await browser.close();
