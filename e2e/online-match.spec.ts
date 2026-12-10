import { test, expect, type Page } from "@playwright/test";
import { trackConsoleErrors } from "./helpers.js";

function extractScore(text: string | null): string {
  const m = text?.match(/(\d+)\s*:\s*(\d+)/);
  if (!m) throw new Error(`score not found in "${text}"`);
  return `${m[1]} : ${m[2]}`;
}

async function readScore(page: Page): Promise<string> {
  return extractScore(await page.getByTestId("score-display").textContent());
}

/** 매번 좌/우를 번갈아 조준하며 샷 키를 눌러서, 상대가 가운데 그대로 있으면 언젠가 못 따라가게 만든다. */
async function aimAndHit(page: Page, direction: "ArrowLeft" | "ArrowRight"): Promise<void> {
  await page.keyboard.down(direction);
  await page.keyboard.press("w");
  await page.keyboard.up(direction);
}

test("two browser contexts create/join a room and see the same synced score", async ({ browser }) => {
  const ctx1 = await browser.newContext();
  const ctx2 = await browser.newContext();
  const page1 = await ctx1.newPage();
  const page2 = await ctx2.newPage();
  const errors1 = trackConsoleErrors(page1);
  const errors2 = trackConsoleErrors(page2);

  await page1.goto("/");
  await page1.getByTestId("create-room-btn").click();
  const code = (await page1.getByTestId("room-code-display").textContent())?.trim();
  expect(code).toBeTruthy();
  expect(code).toHaveLength(4);

  await page2.goto("/");
  await page2.getByTestId("join-code-input").fill(code!);
  await page2.getByTestId("join-room-btn").click();

  // 두 클라이언트 모두 매치가 시작되어 점수판이 떠야 한다.
  await expect(page1.getByTestId("score-display")).toContainText(":", { timeout: 10_000 });
  await expect(page2.getByTestId("score-display")).toContainText(":", { timeout: 10_000 });
  await expect(page1.getByTestId("score-display")).toHaveText(/0\s*:\s*0/);
  await expect(page2.getByTestId("score-display")).toHaveText(/0\s*:\s*0/);

  // 경기 시작 전 10초 블라인드 픽 단계가 끝날 때까지 기다린다 (아무도 고르지 않으면 기본값으로 넘어간다).
  // 시스템 부하로 서버 타이머가 밀릴 수 있어 넉넉하게 기다린다.
  await expect(page1.getByTestId("skill-pick")).toBeHidden({ timeout: 40_000 });

  // 누가 서버/리시버이든 매 차례 좌우를 번갈아 조준해 친다. 상대는 가운데서 그대로 받으려 하므로
  // 랠리가 길어지는 대신, 좌우로 흔들리다 결국 점수가 난다.
  let lastScore = "0 : 0";
  for (let i = 0; i < 20; i++) {
    const direction = i % 2 === 0 ? "ArrowRight" : "ArrowLeft";
    await aimAndHit(page1, direction);
    await aimAndHit(page2, direction);
    await page1.waitForTimeout(700);
    lastScore = await readScore(page1);
    if (lastScore !== "0 : 0") break;
  }

  const score1 = await readScore(page1);
  const score2 = await readScore(page2);

  expect(score1).toBe(score2);
  expect(score1).not.toBe("0 : 0");

  // 회귀 가드: 매치 전체 과정에서 콘솔 에러가 하나도 없어야 한다.
  expect(errors1, `page1 console errors: ${JSON.stringify(errors1)}`).toEqual([]);
  expect(errors2, `page2 console errors: ${JSON.stringify(errors2)}`).toEqual([]);

  await ctx1.close();
  await ctx2.close();
});
