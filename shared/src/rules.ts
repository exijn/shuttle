import { COURT, SCORING } from "./balance.js";
import type { MatchOptions, PlayerSide, Vec2 } from "./types.js";

/** 서버 점수 기준 오른쪽/왼쪽 서비스 코트. */
export function serviceCourtSide(serverScore: number): "right" | "left" {
  return serverScore % 2 === 0 ? "right" : "left";
}

/**
 * point가 받는 쪽의 대각선 단식 서비스 박스 안에 있는지 확인한다.
 * receiverSide: 셔틀을 받는 선수가 있는 쪽(점수를 받는 사람의 진영).
 * serverCourt: 서버가 서브를 넣은 코트(오른쪽/왼쪽) — 대각선이므로 리시버 쪽에서는 반대편.
 */
export function isInServiceBox(point: Vec2, receiverSide: PlayerSide, serverCourt: "right" | "left"): boolean {
  const { halfLength, singlesSideline, shortServiceLine } = COURT;
  // receiverSide가 home(z<0)이면 서비스 박스는 z in [-halfLength, -shortServiceLine]
  // receiverSide가 away(z>0)이면 서비스 박스는 z in [shortServiceLine, halfLength]
  const zMin = receiverSide === "home" ? -halfLength : shortServiceLine;
  const zMax = receiverSide === "home" ? -shortServiceLine : halfLength;
  if (point.z < zMin || point.z > zMax) return false;

  // 대각선: 서버가 right 코트에서 쳤으면 리시버는 자신의 left 하프(서버 기준 반대쪽)에서 받는다.
  // 코트 중앙을 x=0으로 보고, "right"는 서버 본인 기준 x>0, "left"는 x<0이라 정의한다.
  // home은 away를 바라보므로 좌우가 뒤집히지 않는다고 가정(심플화).
  const receiverHalf = serverCourt === "right" ? "left" : "right";
  if (receiverHalf === "right") {
    return point.x >= 0 && point.x <= singlesSideline;
  }
  return point.x <= 0 && point.x >= -singlesSideline;
}

export function isInSinglesCourt(point: Vec2): boolean {
  const { halfLength, singlesSideline } = COURT;
  return Math.abs(point.x) <= singlesSideline && Math.abs(point.z) <= halfLength;
}

export interface SetScore {
  home: number;
  away: number;
}

export interface ScoringState {
  options: MatchOptions;
  sets: SetScore[];
  current: SetScore;
  server: PlayerSide;
}

export function createScoringState(options: MatchOptions, firstServer: PlayerSide): ScoringState {
  return { options, sets: [], current: { home: 0, away: 0 }, server: firstServer };
}

export function isGoldenPoint(current: SetScore, options: MatchOptions): boolean {
  const { targetPoints, deuce } = options;
  const homeNear = current.home >= targetPoints - 1;
  const awayNear = current.away >= targetPoints - 1;
  if (!deuce) return homeNear || awayNear;
  // 듀스: 둘 다 2점차 이내에서 한쪽이 승리 지점에 근접
  return (
    (current.home >= targetPoints - 1 && current.home - current.away >= -1) ||
    (current.away >= targetPoints - 1 && current.away - current.home >= -1)
  );
}

export function isSetOver(current: SetScore, options: MatchOptions): PlayerSide | null {
  const { targetPoints, deuce, deuceHardCapOffset } = { ...options, deuceHardCapOffset: SCORING.deuceHardCapOffset };
  const hardCap = targetPoints + deuceHardCapOffset;
  if (current.home >= hardCap) return "home";
  if (current.away >= hardCap) return "away";

  if (!deuce) {
    if (current.home >= targetPoints) return "home";
    if (current.away >= targetPoints) return "away";
    return null;
  }

  if (current.home >= targetPoints && current.home - current.away >= 2) return "home";
  if (current.away >= targetPoints && current.away - current.home >= 2) return "away";
  return null;
}

/** 득점을 반영하고, 서브 소유권(득점자가 다음 서브)을 갱신한 새 상태를 반환한다. */
export function applyPoint(state: ScoringState, winner: PlayerSide): ScoringState {
  const current: SetScore = {
    home: state.current.home + (winner === "home" ? 1 : 0),
    away: state.current.away + (winner === "away" ? 1 : 0),
  };
  const setWinner = isSetOver(current, state.options);
  if (!setWinner) {
    return { ...state, current, server: winner };
  }
  return {
    ...state,
    sets: [...state.sets, current],
    current: { home: 0, away: 0 },
    server: winner,
  };
}

export function isMatchOver(state: ScoringState): PlayerSide | null {
  let homeSets = 0;
  let awaySets = 0;
  for (const s of state.sets) {
    if (s.home > s.away) homeSets++;
    else awaySets++;
  }
  if (homeSets >= SCORING.setsToWin) return "home";
  if (awaySets >= SCORING.setsToWin) return "away";
  return null;
}
