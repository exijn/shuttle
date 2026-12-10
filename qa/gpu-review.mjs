// 실 GPU(SwiftShader 아님)로 headed Playwright를 돌려 영상/스틸/FPS를 모아
// qa/review/<date>/index.html 리뷰 패키지를 만든다. qa/review/는 gitignore됨.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync, copyFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.QA_BASE_URL ?? "http://localhost:5173";
const DATE_LABEL = new Date().toISOString().slice(0, 10);
const OUT_DIR = path.resolve(__dirname, "review", DATE_LABEL);
const VIDEO_SIZE = { width: 1280, height: 720 };

mkdirSync(OUT_DIR, { recursive: true });

const report = { gpuRenderer: null, scenarios: [] };

async function newRecordingPage(browser) {
  const context = await browser.newContext({ viewport: VIDEO_SIZE, recordVideo: { dir: OUT_DIR, size: VIDEO_SIZE } });
  const page = await context.newPage();
  return { context, page };
}

async function finalizeVideo(context, page, outName) {
  const video = page.video();
  await context.close();
  if (!video) return null;
  const tmpPath = await video.path();
  const finalPath = path.join(OUT_DIR, `${outName}.webm`);
  copyFileSync(tmpPath, finalPath);
  return `${outName}.webm`;
}

async function enterCpuMode(page) {
  await page.goto(`${BASE_URL}/?debug`);
  await page.getByTestId("cpu-practice-btn").click();
  await page.waitForTimeout(11000);
}

async function readFps(page) {
  return page.evaluate(() => ({ avg: window.__qa?.fps.avg ?? 0, min: window.__qa?.fps.min ?? 0 }));
}
async function resetFps(page) {
  await page.evaluate(() => window.__qa?.fps.reset());
}

async function scenarioRally(browser) {
  const { context, page } = await newRecordingPage(browser);
  await enterCpuMode(page);
  await resetFps(page);
  await page.keyboard.press("w");
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press("w");
    await page.waitForTimeout(550);
  }
  const fps = await readFps(page);
  const still = `rally.png`;
  await page.screenshot({ path: path.join(OUT_DIR, still) });
  const video = await finalizeVideo(context, page, "rally");
  report.scenarios.push({ name: "랠리 (CPU 연습, 약 15초)", video, stills: [still], fps });
}

async function scenarioCutscene(browser, skillId, label) {
  const { context, page } = await newRecordingPage(browser);
  await enterCpuMode(page);
  await page.evaluate(() => {
    window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
    window.__qa.setLoadout("away", ["timeStop", "taiChiMaster"]);
  });
  await resetFps(page);
  await page.evaluate((id) => window.__qa.forceSkill("home", id), skillId);
  const stills = [];
  let prevMs = 0;
  for (const ms of [300, 1500, 2600, 3800]) {
    await page.waitForTimeout(ms - prevMs);
    prevMs = ms;
    const name = `cutscene-${skillId}-t${ms}.png`;
    await page.screenshot({ path: path.join(OUT_DIR, name) });
    stills.push(name);
  }
  await page.waitForTimeout(800);
  const fps = await readFps(page);
  const video = await finalizeVideo(context, page, `cutscene-${skillId}`);
  report.scenarios.push({ name: `컷씬: ${label}`, video, stills, fps });
}

async function scenarioChainAndMirror(browser) {
  // 체인(수비 성공)
  {
    const { context, page } = await newRecordingPage(browser);
    await enterCpuMode(page);
    await page.evaluate(() => {
      window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
      window.__qa.setLoadout("away", ["taiChiMaster", "greatWall"]);
    });
    await resetFps(page);
    await page.evaluate(() => window.__qa.forceSkill("home", "dragonDescent"));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__qa.forceDefense("away", "taiChiMaster"));
    await page.waitForTimeout(5500);
    const fps = await readFps(page);
    const still = "chain-transition.png";
    await page.screenshot({ path: path.join(OUT_DIR, still) });
    const video = await finalizeVideo(context, page, "chain-transition");
    report.scenarios.push({ name: "체인 전환 (그러나——! 수비 성공)", video, stills: [still], fps });
  }
  // 미러 클래시
  {
    const { context, page } = await newRecordingPage(browser);
    await enterCpuMode(page);
    await page.evaluate(() => {
      window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
      window.__qa.setLoadout("away", ["dragonDescent", "greatWall"]);
    });
    await resetFps(page);
    await page.evaluate(() => window.__qa.forceSkill("home", "dragonDescent"));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__qa.forceDefense("away", "dragonDescent"));
    await page.waitForTimeout(5500);
    const fps = await readFps(page);
    const still = "mirror-clash.png";
    await page.screenshot({ path: path.join(OUT_DIR, still) });
    const video = await finalizeVideo(context, page, "mirror-clash");
    report.scenarios.push({ name: "미러 클래시 (같은 스킬 충돌)", video, stills: [still], fps });
  }
}

async function main() {
  const browser = await chromium.launch({ headless: false, args: ["--use-angle=d3d11", "--ignore-gpu-blocklist"] });

  // 실 GPU 확인 (SwiftShader가 아님을 검증)
  {
    const page = await browser.newPage();
    await page.goto("https://webglreport.com/");
    await page.waitForTimeout(1500);
    report.gpuRenderer = await page.evaluate(() => {
      const el = Array.from(document.querySelectorAll("tr")).find((tr) => tr.textContent?.includes("Unmasked Renderer"));
      return el?.textContent?.replace("Unmasked Renderer:", "").trim() ?? "unknown";
    });
    await page.close();
  }
  console.log(`[gpu-review] GPU: ${report.gpuRenderer}`);

  console.log("[gpu-review] 랠리...");
  await scenarioRally(browser);

  console.log("[gpu-review] 스킬 컷씬 4종...");
  await scenarioCutscene(browser, "dragonDescent", "용신강림");
  await scenarioCutscene(browser, "greatWall", "만리장성");
  await scenarioCutscene(browser, "timeStop", "시공정지");
  await scenarioCutscene(browser, "taiChiMaster", "태극권 고수");

  console.log("[gpu-review] 체인 전환 + 미러 클래시...");
  await scenarioChainAndMirror(browser);

  await browser.close();

  writeFileSync(path.join(OUT_DIR, "report.json"), JSON.stringify(report, null, 2));

  const rows = report.scenarios
    .map(
      (s) => `
    <section>
      <h2>${s.name}</h2>
      <p>FPS 평균 ${s.fps.avg.toFixed(1)} / 최소 ${s.fps.min.toFixed(1)}</p>
      ${s.video ? `<video controls width="640" src="${s.video}"></video>` : ""}
      <div class="stills">
        ${s.stills.map((f) => `<img src="${f}" width="320" />`).join("\n")}
      </div>
    </section>`
    )
    .join("\n");

  const html = `<!doctype html>
<html lang="ko"><head><meta charset="utf-8" /><title>셔틀 비주얼 리뷰 ${DATE_LABEL}</title>
<style>
  body { font-family: system-ui, sans-serif; background: #111; color: #eee; padding: 24px; }
  section { margin-bottom: 40px; border-bottom: 1px solid #333; padding-bottom: 24px; }
  h1 { font-size: 20px; } h2 { font-size: 16px; color: #ffd77a; }
  .stills { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 8px; }
  img { border: 1px solid #444; }
  video { display: block; margin-top: 8px; background: #000; }
</style></head>
<body>
  <h1>셔틀 비주얼 리뷰 — ${DATE_LABEL}</h1>
  <p>GPU: ${report.gpuRenderer}</p>
  ${rows}
</body></html>`;
  writeFileSync(path.join(OUT_DIR, "index.html"), html);

  console.log(`[gpu-review] 완료 → ${path.join(OUT_DIR, "index.html")}`);
  console.log(`[gpu-review] 생성된 파일: ${readdirSync(OUT_DIR).length}개`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
