import { describe, expect, it } from "vitest";
import { COURT } from "./balance.js";
import { planShot } from "./shotPlanner.js";
import { clearsNet, samplePosition } from "./trajectory.js";
import type { PlayerSide, RequestedShotKey } from "./types.js";

const SHOT_TYPES: RequestedShotKey[] = ["longShot", "smash", "drop", "drive", "serveLongHigh", "serveShort"];

function randomHitterPos(side: PlayerSide) {
  const z = side === "home" ? -Math.random() * COURT.halfLength : Math.random() * COURT.halfLength;
  const x = (Math.random() - 0.5) * 2 * COURT.singlesSideline;
  return { x, y: 0, z };
}

describe("planShot net clearance", () => {
  for (const shotType of SHOT_TYPES) {
    it(`${shotType} clears the net for almost any hitter position and aim`, () => {
      let failures = 0;
      const trials = 300;
      for (let i = 0; i < trials; i++) {
        const side: PlayerSide = i % 2 === 0 ? "home" : "away";
        const pos = randomHitterPos(side);
        const lateral = Math.random() * 2 - 1;
        const depth = Math.random() * 2 - 1;
        const planned = planShot(side, pos, shotType, { lateral, depth }, 1, 0.35);
        if (!clearsNet(planned.trajectory, 0, COURT.netHeight)) failures++;
      }
      // 아주 가까이서 친 극단적인 경우를 제외하면 거의 항상 넘어야 한다 (받기 쉬운 캐주얼 게임 지향).
      expect(failures / trials).toBeLessThan(0.08);
    });
  }

  it("lands exactly at the requested target point", () => {
    const planned = planShot("home", { x: 0, y: 0, z: -3 }, "longShot", { lateral: 0.4, depth: 0.5 }, 1, 0.35);
    const landing = samplePosition(planned.trajectory, planned.trajectory.flightTime);
    expect(landing.x).toBeCloseTo(planned.target.x, 5);
    expect(landing.z).toBeCloseTo(planned.target.z, 5);
  });
});
