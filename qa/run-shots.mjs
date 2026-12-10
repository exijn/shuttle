#!/usr/bin/env node
// 결정론적 시나리오를 ?debug로 구동해 스크린샷과 콘솔/FPS 리포트를 qa/shots/<run-label>/에 저장한다.
import { chromium } from "@playwright/test";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const BASE_URL = process.env.QA_BASE_URL ?? "http://localhost:5173";
const RUN_LABEL = process.argv[2] ?? new Date().toISOString().replace(/[:.]/g, "-");
// 전체 실행이 ~10분을 넘어 로컬 타임아웃에 걸릴 때, "ui" 또는 "cutscenes"로 절반만 나눠 돌릴 수 있다.
const ONLY_PHASE = process.argv[3] ?? "all";
const OUT_DIR = path.resolve(__dirname, "shots", RUN_LABEL);

const PRIMARY = { name: "1920x1080", width: 1920, height: 1080 };
const RESOLUTIONS = [
  { name: "1280x720", width: 1280, height: 720 },
  { name: "1366x768", width: 1366, height: 768 },
  PRIMARY,
  { name: "2560x1440", width: 2560, height: 1440 },
];

const report = { runLabel: RUN_LABEL, startedAt: new Date().toISOString(), scenarios: [] };

function shotDir(resName) {
  const dir = path.join(OUT_DIR, resName);
  mkdirSync(dir, { recursive: true });
  return dir;
}

function attachConsoleCapture(page, record) {
  page.on("console", (msg) => {
    const t = msg.type();
    if (t === "error" || t === "warning") record.push({ type: t, text: msg.text() });
  });
  page.on("pageerror", (err) => record.push({ type: "pageerror", text: String(err?.message ?? err) }));
}

async function newPage(browser, resolution) {
  const context = await browser.newContext({ viewport: { width: resolution.width, height: resolution.height } });
  const page = await context.newPage();
  const consoleIssues = [];
  attachConsoleCapture(page, consoleIssues);
  return { context, page, consoleIssues };
}

async function qa(page) {
  return page.evaluate(() => window.__qa);
}

async function resetFps(page) {
  await page.evaluate(() => window.__qa?.fps.reset());
}

async function readFps(page) {
  return page.evaluate(() => ({ avg: window.__qa?.fps.avg ?? 0, min: window.__qa?.fps.min ?? 0 }));
}

async function getEvents(page) {
  return page.evaluate(() => window.__qa?.getEvents() ?? []);
}

async function waitForEventType(page, type, timeoutMs = 10000) {
  const start = Date.now();
  let seenBefore = (await getEvents(page)).length;
  while (Date.now() - start < timeoutMs) {
    const events = await getEvents(page);
    const newOnes = events.slice(seenBefore);
    if (newOnes.includes(type)) return true;
    seenBefore = events.length;
    await page.waitForTimeout(80);
  }
  return false;
}

async function recordScenario(name, resName, consoleIssues, fps, extra = {}) {
  report.scenarios.push({ name, resolution: resName, consoleIssues, fps, ...extra });
}

async function enterCpuMode(page) {
  await page.goto(`${BASE_URL}/?debug`);
  await page.getByTestId("cpu-practice-btn").click();
  await page.waitForTimeout(300);
}

async function shoot(page, resName, scenarioId, frameLabel) {
  const file = path.join(shotDir(resName), `${scenarioId}${frameLabel ? "-" + frameLabel : ""}.png`);
  await page.screenshot({ path: file });
  return file;
}

// ---------- 시나리오 ----------

async function scenarioLobby(browser, resolution) {
  const { context, page, consoleIssues } = await newPage(browser, resolution);
  await page.goto(`${BASE_URL}/?debug`);
  await page.waitForTimeout(400);
  await shoot(page, resolution.name, "01-lobby");
  await recordScenario("lobby", resolution.name, consoleIssues, null);
  await context.close();
}

async function scenarioRoomWaiting(browser, resolution) {
  const { context, page, consoleIssues } = await newPage(browser, resolution);
  await page.goto(`${BASE_URL}/`);
  await page.getByTestId("create-room-btn").click();
  await page.waitForTimeout(400);
  await shoot(page, resolution.name, "02-room-waiting");
  await recordScenario("room-waiting", resolution.name, consoleIssues, null);
  await context.close();
}

async function scenarioJoinSkillPick(browser, resolution) {
  const { context: ctx1, page: page1, consoleIssues: ci1 } = await newPage(browser, resolution);
  const { context: ctx2, page: page2, consoleIssues: ci2 } = await newPage(browser, resolution);
  await page1.goto(`${BASE_URL}/`);
  await page1.getByTestId("create-room-btn").click();
  const code = (await page1.getByTestId("room-code-display").textContent())?.trim();
  await page2.goto(`${BASE_URL}/`);
  await page2.getByTestId("join-code-input").fill(code ?? "");
  await page2.getByTestId("join-room-btn").click();
  await page2.waitForTimeout(600);
  await shoot(page2, resolution.name, "03-joined-skillpick");
  await recordScenario("joined-skillpick", resolution.name, [...ci1, ...ci2], null);
  await ctx1.close();
  await ctx2.close();
}

/** 홈이 dragonDescent로 연속 득점하도록 강제해, 골든포인트/세트종료/매치결과를 빠르게 재현한다. */
async function scenarioScoringFlow(browser, resolution, { captureGolden, captureSetEnd, captureMatchEnd }) {
  const { context, page, consoleIssues } = await newPage(browser, resolution);
  await enterCpuMode(page);
  await page.waitForTimeout(11000); // 10초 픽 단계 통과 (타이머 드리프트 감안)

  await page.evaluate(() => {
    window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
    window.__qa.setLoadout("away", ["greatWall", "timeStop"]); // taiChiMaster/mirror 불가 조합
  });

  let goldenShot = false;
  let setEndShot = false;
  let matchEndShot = false;

  for (let i = 0; i < 20; i++) {
    const score = await page.evaluate(() => window.__qa.getScore());
    const phase = await page.evaluate(() => window.__qa.getPhase());
    if (phase === "matchEnded") break;

    if (captureGolden && !goldenShot && score.home === 6) {
      await page.waitForTimeout(600);
      await shoot(page, resolution.name, "golden-point");
      goldenShot = true;
    }

    await page.evaluate(() => window.__qa.forceSkill("home", "dragonDescent"));
    const resolved = await waitForEventType(page, "rallyEnd", 8000);
    if (resolved && captureSetEnd && !setEndShot) {
      const events = await getEvents(page);
      if (events.includes("setEnd")) {
        await page.waitForTimeout(150);
        await shoot(page, resolution.name, "set-end");
        setEndShot = true;
      }
    }
    if (resolved && captureMatchEnd && !matchEndShot) {
      const events = await getEvents(page);
      if (events.includes("matchEnd")) {
        await page.waitForTimeout(150);
        await shoot(page, resolution.name, "match-result");
        matchEndShot = true;
        break;
      }
    }
    await page.waitForTimeout(200);
  }

  await recordScenario("scoring-flow", resolution.name, consoleIssues, null, { goldenShot, setEndShot, matchEndShot });
  await context.close();
}

async function scenarioServeStances(browser, resolution) {
  const { context, page, consoleIssues } = await newPage(browser, resolution);
  await enterCpuMode(page);
  await page.waitForTimeout(11000);
  await shoot(page, resolution.name, "serve-stance-right-home");

  await page.evaluate(() => {
    window.__qa.setLoadout("home", ["greatWall", "timeStop"]);
    window.__qa.setLoadout("away", ["dragonDescent", "greatWall"]);
    window.__qa.forceSkill("away", "dragonDescent");
  });
  await waitForEventType(page, "rallyEnd", 8000);
  await page.waitForTimeout(300);
  await shoot(page, resolution.name, "serve-stance-left-away-serving");

  await recordScenario("serve-stances", resolution.name, consoleIssues, null);
  await context.close();
}

async function scenarioRallyAndContacts(browser, resolution) {
  const { context, page, consoleIssues } = await newPage(browser, resolution);
  await enterCpuMode(page);
  await page.waitForTimeout(11000);
  await resetFps(page);

  // 서브
  await page.keyboard.press("w");
  await page.waitForTimeout(250);
  await shoot(page, resolution.name, "rally-midflight");

  const hits = {};
  const shotAttempts = [
    { key: "w", label: "forehand-longshot" },
    { key: "s", label: "drop" },
    { key: "d", label: "drive" },
  ];
  for (const attempt of shotAttempts) {
    for (let i = 0; i < 8 && !hits[attempt.label]; i++) {
      await page.keyboard.press(attempt.key);
      const got = await waitForEventType(page, "hit", 1500);
      if (got) {
        await shoot(page, resolution.name, `contact-${attempt.label}`);
        hits[attempt.label] = true;
      }
    }
  }

  // 점프 스매시 시도: Space를 누른 채 A
  await page.keyboard.down("Space");
  for (let i = 0; i < 10 && !hits["jump-smash-or-smash"]; i++) {
    await page.keyboard.press("a");
    const got = await waitForEventType(page, "hit", 1200);
    if (got) {
      await shoot(page, resolution.name, "contact-jumpsmash-attempt");
      hits["jump-smash-or-smash"] = true;
    }
  }
  await page.keyboard.up("Space");

  // 긴 랠리 가속: 중앙으로만 계속 반환해 10타 이상 이어간다
  for (let i = 0; i < 14; i++) {
    await page.keyboard.press("w");
    await page.waitForTimeout(500);
  }
  await shoot(page, resolution.name, "long-rally-speedup");

  const fps = await readFps(page);
  await recordScenario("rally-and-contacts", resolution.name, consoleIssues, fps, { hits });
  await context.close();
}

async function scenarioPanicAndStun(browser, resolution) {
  const { context, page, consoleIssues } = await newPage(browser, resolution);
  await enterCpuMode(page);
  await page.waitForTimeout(11000);

  // panic: 아무 쪽이나 rallyEnd가 나는 순간을 잡는다 (away가 greatWall로 강제 득점하게 해 빠르게 유도)
  await page.evaluate(() => {
    window.__qa.setLoadout("home", ["timeStop", "greatWall"]);
    window.__qa.setLoadout("away", ["greatWall", "timeStop"]);
    window.__qa.forceSkill("away", "greatWall");
  });
  await waitForEventType(page, "hit", 8000); // greatWall 캐스팅 후 이어지는 샷
  const endedSoon = await waitForEventType(page, "rallyEnd", 5000);
  if (endedSoon) {
    await page.waitForTimeout(80);
    await shoot(page, resolution.name, "panic-reaction");
  }

  // stun: timeStop으로 home을 얼린다 (disrupt 계열은 우리 4개 스킬 중 수비 수단이 없음)
  await page.evaluate(() => window.__qa.forceSkill("home", "timeStop"));
  await waitForEventType(page, "skillResolved", 8000);
  await page.waitForTimeout(400);
  await shoot(page, resolution.name, "stun-frozen-opponent");

  await recordScenario("panic-and-stun", resolution.name, consoleIssues, null, { endedSoon });
  await context.close();
}

const CUTSCENE_FRAME_OFFSETS_MS = [300, 1200, 2300, 3200, 4300];

async function scenarioCutscene(browser, resolution, skillId) {
  const { context, page, consoleIssues } = await newPage(browser, resolution);
  await enterCpuMode(page);
  await page.waitForTimeout(11000);
  await page.evaluate(() => {
    window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
    window.__qa.setLoadout("away", ["timeStop", "greatWall"]); // taiChiMaster 없음 → 공격계는 안 막힘
  });
  await page.evaluate((id) => window.__qa.forceSkill("home", id), skillId);
  let prevMs = 0;
  for (const ms of CUTSCENE_FRAME_OFFSETS_MS) {
    await page.waitForTimeout(ms - prevMs);
    prevMs = ms;
    await shoot(page, resolution.name, `cutscene-${skillId}`, `t${ms}`);
  }
  await recordScenario(`cutscene-${skillId}`, resolution.name, consoleIssues, null);
  await context.close();
}

async function scenarioChainAndMirror(browser, resolution) {
  // 체인(수비 성공)
  {
    const { context, page, consoleIssues } = await newPage(browser, resolution);
    await enterCpuMode(page);
    await page.waitForTimeout(11000);
    await page.evaluate(() => {
      window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
      window.__qa.setLoadout("away", ["taiChiMaster", "greatWall"]);
    });
    await page.evaluate(() => window.__qa.forceSkill("home", "dragonDescent"));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__qa.forceDefense("away", "taiChiMaster"));
    await page.waitForTimeout(3200); // 공격 컷씬 남은 시간
    await shoot(page, resolution.name, "chain-transition", "that-however");
    await page.waitForTimeout(1500);
    await shoot(page, resolution.name, "chain-transition", "defense-cutscene");
    await page.waitForTimeout(3000);
    await shoot(page, resolution.name, "chain-transition", "result");
    await recordScenario("chain-transition", resolution.name, consoleIssues, null);
    await context.close();
  }
  // 미러 클래시
  {
    const { context, page, consoleIssues } = await newPage(browser, resolution);
    await enterCpuMode(page);
    await page.waitForTimeout(11000);
    await page.evaluate(() => {
      window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
      window.__qa.setLoadout("away", ["dragonDescent", "greatWall"]);
    });
    await page.evaluate(() => window.__qa.forceSkill("home", "dragonDescent"));
    await page.waitForTimeout(1500);
    await page.evaluate(() => window.__qa.forceDefense("away", "dragonDescent"));
    await page.waitForTimeout(3200);
    await shoot(page, resolution.name, "mirror-clash", "that-however");
    await page.waitForTimeout(1500);
    await shoot(page, resolution.name, "mirror-clash", "mirrored-cutscene");
    await page.waitForTimeout(3000);
    await shoot(page, resolution.name, "mirror-clash", "result");
    await recordScenario("mirror-clash", resolution.name, consoleIssues, null);
    await context.close();
  }
}

async function scenarioOngoingWall(browser, resolution) {
  const { context, page, consoleIssues } = await newPage(browser, resolution);
  await enterCpuMode(page);
  await page.waitForTimeout(11000);
  await page.evaluate(() => {
    window.__qa.setLoadout("home", ["greatWall", "timeStop"]);
    window.__qa.setLoadout("away", ["timeStop", "dragonDescent"]);
  });
  await page.evaluate(() => window.__qa.forceSkill("home", "greatWall"));
  await waitForEventType(page, "hit", 8000);
  await page.waitForTimeout(500);
  await shoot(page, resolution.name, "ongoing-wall-during-rally");
  await recordScenario("ongoing-wall", resolution.name, consoleIssues, null);
  await context.close();
}

async function scenarioQuality(browser, resolution) {
  for (const level of ["low", "medium", "high"]) {
    const { context, page, consoleIssues } = await newPage(browser, resolution);
    await enterCpuMode(page);
    await page.waitForTimeout(11000);
    await page.evaluate((l) => window.__qa.setQuality(l), level);
    await page.evaluate(() => {
      window.__qa.setLoadout("home", ["dragonDescent", "greatWall"]);
      window.__qa.setLoadout("away", ["timeStop", "greatWall"]);
    });
    await page.evaluate(() => window.__qa.forceSkill("home", "dragonDescent"));
    await page.waitForTimeout(2300);
    await shoot(page, resolution.name, `quality-${level}`);
    await recordScenario(`quality-${level}`, resolution.name, consoleIssues, null);
    await context.close();
  }
}

async function main() {
  mkdirSync(OUT_DIR, { recursive: true });
  const browser = await chromium.launch();

  console.log(`[qa] run label: ${RUN_LABEL} (phase: ${ONLY_PHASE})`);

  if (ONLY_PHASE === "all" || ONLY_PHASE === "ui") {
    for (const res of RESOLUTIONS) {
      console.log(`[qa] UI scenarios @ ${res.name}`);
      await scenarioLobby(browser, res);
      await scenarioRoomWaiting(browser, res);
      await scenarioJoinSkillPick(browser, res);
    }

    console.log("[qa] scoring flow (golden point / set end / match result)");
    await scenarioScoringFlow(browser, PRIMARY, { captureGolden: true, captureSetEnd: true, captureMatchEnd: true });
    await scenarioScoringFlow(browser, RESOLUTIONS[0], { captureGolden: true, captureSetEnd: false, captureMatchEnd: false });

    console.log("[qa] serve stances");
    await scenarioServeStances(browser, PRIMARY);

    console.log("[qa] rally + contact frames + long rally speed-up");
    await scenarioRallyAndContacts(browser, PRIMARY);

    console.log("[qa] panic + stun");
    await scenarioPanicAndStun(browser, PRIMARY);
  }

  if (ONLY_PHASE === "all" || ONLY_PHASE === "cutscenes") {
    console.log("[qa] skill cutscenes (4)");
    for (const skillId of ["dragonDescent", "greatWall", "timeStop", "taiChiMaster"]) {
      await scenarioCutscene(browser, PRIMARY, skillId);
    }

    console.log("[qa] chain transition + mirror clash");
    await scenarioChainAndMirror(browser, PRIMARY);

    console.log("[qa] ongoing wall effect");
    await scenarioOngoingWall(browser, PRIMARY);

    console.log("[qa] graphics quality low/medium/high");
    await scenarioQuality(browser, PRIMARY);
  }

  await browser.close();

  report.finishedAt = new Date().toISOString();
  const reportName = ONLY_PHASE === "all" ? "report.json" : `report-${ONLY_PHASE}.json`;
  writeFileSync(path.join(OUT_DIR, reportName), JSON.stringify(report, null, 2));
  console.log(`[qa] done. ${report.scenarios.length} scenario captures.`);
  console.log(`[qa] output: ${OUT_DIR}`);

  const totalConsoleIssues = report.scenarios.reduce((sum, s) => sum + (s.consoleIssues?.length ?? 0), 0);
  console.log(`[qa] console errors/warnings total: ${totalConsoleIssues}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
