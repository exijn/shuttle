import type { Page } from "@playwright/test";

/** 콘솔 에러/페이지 에러를 모아서 테스트 끝에 0건인지 확인할 수 있게 한다 (회귀 가드). */
export function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(msg.text());
  });
  page.on("pageerror", (err) => errors.push(String(err?.message ?? err)));
  return errors;
}

export async function enterCpuDebugMode(page: Page): Promise<void> {
  await page.goto("/?debug");
  await page.getByTestId("cpu-practice-btn").click();
}

export interface QaBridgeHandle {
  getPhase(): Promise<string>;
  forceSkill(side: "home" | "away", skillId: string): Promise<void>;
  resetFps(): Promise<void>;
  readFps(): Promise<{ avg: number; min: number }>;
}

export function qaBridge(page: Page): QaBridgeHandle {
  return {
    getPhase: () => page.evaluate(() => (window as unknown as { __qa: { getPhase(): string } }).__qa.getPhase()),
    forceSkill: (side, skillId) =>
      page.evaluate(
        ({ side, skillId }) => (window as unknown as { __qa: { forceSkill(s: string, id: string): void } }).__qa.forceSkill(side, skillId),
        { side, skillId }
      ),
    resetFps: () => page.evaluate(() => (window as unknown as { __qa: { fps: { reset(): void } } }).__qa.fps.reset()),
    readFps: () =>
      page.evaluate(() => {
        const qa = (window as unknown as { __qa: { fps: { avg: number; min: number } } }).__qa;
        return { avg: qa.fps.avg, min: qa.fps.min };
      }),
  };
}
