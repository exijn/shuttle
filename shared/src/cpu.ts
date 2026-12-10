import { COURT } from "./balance.js";
import type { MatchState } from "./sim.js";
import type { PlayerSide, RequestedShotKey, ShotReservation } from "./types.js";

export type CpuDifficulty = "easy" | "normal";

const DIFFICULTY_TUNING: Record<CpuDifficulty, { aimJitter: number; aggression: number; serveSafety: number }> = {
  easy: { aimJitter: 0.55, aggression: 0.25, serveSafety: 0.5 },
  normal: { aimJitter: 0.3, aggression: 0.55, serveSafety: 0.3 },
};

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * CPU가 서브할 때의 예약을 고른다. rng()는 0..1 난수 생성기(테스트에서는 시드 고정).
 */
export function chooseCpuServe(difficulty: CpuDifficulty, rng: () => number): ShotReservation {
  const tuning = DIFFICULTY_TUNING[difficulty];
  const shotType: RequestedShotKey = rng() < 0.7 ? "serveLongHigh" : "serveShort";
  const lateral = clamp((rng() - 0.5) * 2 * tuning.serveSafety, -0.6, 0.6);
  const depth = 0.2 + rng() * 0.3;
  return { shotType, lateral, depth, jump: false };
}

/**
 * CPU가 받아칠 때의 예약을 고른다. opponentX는 상대의 현재 x좌표(빈 공간을 노리기 위함).
 */
export function chooseCpuReturn(
  difficulty: CpuDifficulty,
  shuttleHeightAtContact: number,
  opponentX: number,
  rng: () => number
): ShotReservation {
  const tuning = DIFFICULTY_TUNING[difficulty];
  const highBall = shuttleHeightAtContact >= 1.4;

  let shotType: RequestedShotKey;
  const roll = rng();
  if (highBall && roll < tuning.aggression) {
    shotType = "smash";
  } else if (roll < 0.35) {
    shotType = "drop";
  } else if (roll < 0.7) {
    shotType = "longShot";
  } else {
    shotType = "drive";
  }

  // 상대가 서 있는 쪽의 반대편을 노린다 (빈 공간 공략)
  const awayFromOpponent = -Math.sign(opponentX || rng() - 0.5);
  const lateral = clamp(awayFromOpponent * (0.4 + rng() * 0.5) + (rng() - 0.5) * tuning.aimJitter, -1, 1);
  const depth = clamp(-0.3 + rng() * 1.3, -1, 1);
  const jump = highBall && rng() < 0.3;

  return { shotType, lateral, depth, jump };
}

export interface CpuDecisionContext {
  state: MatchState;
  side: PlayerSide;
  difficulty: CpuDifficulty;
}

/** CPU 쪽이 지금 결정을 내려야 하는 상황인지 판단한다 (서브 차례거나, 받을 차례거나). */
export function cpuShouldDecide(ctx: CpuDecisionContext): boolean {
  const { state, side } = ctx;
  if (state.players[side].reservation) return false;
  if (state.phase === "preServe") return state.scoring.server === side;
  if (state.phase === "inRally") {
    const receiverSide: PlayerSide = state.shuttle.lastHitter === "home" ? "away" : "home";
    return receiverSide === side;
  }
  return false;
}

export function decideCpuShot(ctx: CpuDecisionContext, rng: () => number): ShotReservation {
  const { state, side, difficulty } = ctx;
  if (state.phase === "preServe") {
    return chooseCpuServe(difficulty, rng);
  }
  const opponent = state.players[side === "home" ? "away" : "home"];
  const approxHeight = COURT.netHeight + rng() * 1.5;
  return chooseCpuReturn(difficulty, approxHeight, opponent.pos.x, rng);
}
