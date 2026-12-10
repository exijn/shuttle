import { test, expect } from "@playwright/test";
import { trackConsoleErrors, enterCpuDebugMode, qaBridge } from "./helpers.js";

/**
 * 완전히 깨진 화면(검정/단색 프레임)을 잡기 위한 최소한의 스모크 체크.
 * 픽셀 단위 비교가 아니라, 스크린샷 PNG 바이트 크기로 "내용이 있는지"만 가늠한다 —
 * 단색 화면은 PNG 압축률이 매우 높아 파일이 비정상적으로 작아진다.
 */
async function expectNonBlankScreenshot(buffer: Buffer, minBytes = 8_000): Promise<void> {
  expect(buffer.length, `screenshot too small (${buffer.length} bytes) — likely a blank/solid frame`).toBeGreaterThan(minBytes);
}

test.describe("스모크: 핵심 화면이 빈 프레임으로 깨지지 않는다", () => {
  test("로비 화면", async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await page.goto("/?debug");
    await page.waitForTimeout(500);
    const buf = await page.screenshot();
    await expectNonBlankScreenshot(buf);
    expect(errors).toEqual([]);
  });

  test("CPU 연습 모드 랠리 화면", async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await enterCpuDebugMode(page);
    await page.waitForTimeout(11_000); // 블라인드 픽 단계 통과
    await page.keyboard.press("w");
    await page.waitForTimeout(300);
    const buf = await page.screenshot();
    await expectNonBlankScreenshot(buf);
    expect(errors).toEqual([]);
  });

  test("스킬 컷씬 화면", async ({ page }) => {
    const errors = trackConsoleErrors(page);
    await enterCpuDebugMode(page);
    await page.waitForTimeout(11_000);
    const bridge = qaBridge(page);
    await bridge.forceSkill("home", "dragonDescent");
    await page.waitForTimeout(1_500);
    expect(await bridge.getPhase()).toBe("skillCutscene");
    const buf = await page.screenshot();
    await expectNonBlankScreenshot(buf);
    expect(errors).toEqual([]);
  });
});

test.describe("성능 예산 (디버그 모드, 느슨한 하한 — 샌드박스 환경 편차 감안)", () => {
  // 목표치는 GAME_DESIGN.md 기준 랠리 60fps / 컷씬 30fps(중간 그래픽, 노트북 기준)이지만,
  // 공유 자원 CI/샌드박스 환경에서는 그보다 훨씬 낮게 나올 수 있다. 여기서는 "완전히 주저앉지
  // 않았는지"만 잡는 매우 느슨한 하한을 둔다. 실제 60/30fps 달성 여부는 실제 노트북에서 사람이
  // docs/QA.md의 report.json 수치를 보고 판단한다.
  test("랠리 중 FPS가 바닥을 치지 않는다", async ({ page }) => {
    await enterCpuDebugMode(page);
    await page.waitForTimeout(11_000);
    const bridge = qaBridge(page);
    await bridge.resetFps();
    await page.keyboard.press("w");
    await page.waitForTimeout(3_000);
    const fps = await bridge.readFps();
    expect(fps.avg, `rally avg fps too low: ${fps.avg}`).toBeGreaterThan(5);
  });

  test("컷씬 중 FPS가 바닥을 치지 않는다", async ({ page }) => {
    await enterCpuDebugMode(page);
    await page.waitForTimeout(11_000);
    const bridge = qaBridge(page);
    await bridge.forceSkill("home", "dragonDescent");
    await page.waitForTimeout(500);
    await bridge.resetFps();
    await page.waitForTimeout(3_000);
    const fps = await bridge.readFps();
    expect(fps.avg, `cutscene avg fps too low: ${fps.avg}`).toBeGreaterThan(3);
  });
});
