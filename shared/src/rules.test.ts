import { describe, expect, it } from "vitest";
import {
  applyPoint,
  createScoringState,
  isInServiceBox,
  isInSinglesCourt,
  isMatchOver,
  isSetOver,
  serviceCourtSide,
} from "./rules.js";
import type { MatchOptions } from "./types.js";

describe("serviceCourtSide", () => {
  it("even score serves from the right, odd from the left", () => {
    expect(serviceCourtSide(0)).toBe("right");
    expect(serviceCourtSide(1)).toBe("left");
    expect(serviceCourtSide(4)).toBe("right");
  });
});

describe("isInServiceBox", () => {
  it("accepts a point inside the diagonal box and rejects outside", () => {
    // 서버가 right 코트에서 쳐서 home을 받는 away 쪽(z>0)의 left 하프로 가야 정상
    expect(isInServiceBox({ x: -1, z: 4 }, "away", "right")).toBe(true);
    // 반대편(x>0)이면 대각선이 아니므로 폴트
    expect(isInServiceBox({ x: 1, z: 4 }, "away", "right")).toBe(false);
    // 쇼트 서비스 라인보다 짧으면 폴트
    expect(isInServiceBox({ x: -1, z: 1 }, "away", "right")).toBe(false);
  });
});

describe("isInSinglesCourt", () => {
  it("rejects points outside the singles sidelines", () => {
    expect(isInSinglesCourt({ x: 0, z: 0 })).toBe(true);
    expect(isInSinglesCourt({ x: 3, z: 0 })).toBe(false);
  });
});

describe("scoring", () => {
  const noDeuce: MatchOptions = { targetPoints: 7, deuce: false };
  const withDeuce: MatchOptions = { targetPoints: 7, deuce: true };

  it("ends the set at target points with no deuce", () => {
    expect(isSetOver({ home: 7, away: 5 }, noDeuce)).toBe("home");
    expect(isSetOver({ home: 6, away: 5 }, noDeuce)).toBeNull();
  });

  it("requires a 2-point lead with deuce on, capped at target+9", () => {
    expect(isSetOver({ home: 7, away: 6 }, withDeuce)).toBeNull();
    expect(isSetOver({ home: 8, away: 6 }, withDeuce)).toBe("home");
    expect(isSetOver({ home: 16, away: 15 }, withDeuce)).toBe("home");
  });

  it("applyPoint hands serve to the scorer and rolls into a new set", () => {
    let state = createScoringState(noDeuce, "home");
    for (let i = 0; i < 6; i++) state = applyPoint(state, "home");
    expect(state.current.home).toBe(6);
    state = applyPoint(state, "home");
    expect(state.sets).toHaveLength(1);
    expect(state.current).toEqual({ home: 0, away: 0 });
    expect(state.server).toBe("home");
  });

  it("isMatchOver requires 2 sets won", () => {
    let state = createScoringState(noDeuce, "home");
    expect(isMatchOver(state)).toBeNull();
    for (let s = 0; s < 2; s++) {
      for (let i = 0; i < 7; i++) state = applyPoint(state, "home");
    }
    expect(isMatchOver(state)).toBe("home");
  });
});
