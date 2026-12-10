import { COURT, NET_CLEARANCE_MARGIN, SHOTS, SERVE } from "./balance.js";
import { solveArcClearingHeight, type Trajectory } from "./trajectory.js";
import type { PlayerSide, ShotReservation, ShotType, Vec3 } from "./types.js";

/** 샷 종류별로, 상대 코트 안에서 노리는 깊이(네트에서부터의 거리) 범위. 0=네트, 1=베이스라인. */
const DEPTH_ZONE: Record<ShotType, [number, number]> = {
  longShot: [0.55, 0.95],
  jumpLongShot: [0.55, 0.95],
  smash: [0.08, 0.55],
  jumpSmash: [0.08, 0.5],
  drop: [0.04, 0.22],
  drive: [0.25, 0.75],
  chanceBall: [0.45, 0.7],
  serveLongHigh: [0.55, 0.92],
  // 쇼트 서비스 라인(1.98m, 전체 길이의 약 0.2955) 바로 너머를 노린다
  serveShort: [0.32, 0.42],
};

/** 라켓이 셔틀에 닿는 대략적인 높이. 애니메이션/연출 참고용이며 네트 통과 여부에는 영향 없음
 * (네트 통과는 NET_CLEARANCE_MARGIN으로 별도 보장한다). */
const HIT_HEIGHT: Record<ShotType, number> = {
  longShot: 1.4,
  jumpLongShot: 1.8,
  smash: 1.6,
  jumpSmash: 2.1,
  drop: 1.1,
  drive: 1.0,
  chanceBall: 0.9,
  serveLongHigh: 0.85,
  serveShort: 0.85,
};

export interface PlannedShot {
  shotType: ShotType;
  trajectory: Trajectory;
  target: Vec3;
  recovery: number;
}

function flightTimeFor(shotType: ShotType): number {
  switch (shotType) {
    case "longShot":
      return SHOTS.longShot.minFlightTime;
    case "jumpLongShot":
      return SHOTS.jumpLongShot.minFlightTime;
    case "smash":
      return SHOTS.smash.minFlightTime;
    case "jumpSmash":
      return SHOTS.jumpSmash.minFlightTime;
    case "drop":
      return SHOTS.drop.minFlightTime;
    case "drive":
      return SHOTS.drive.minFlightTime;
    case "chanceBall":
      return SHOTS.chanceBall.minFlightTime;
    case "serveLongHigh":
      return SERVE.longHigh.flightTime;
    case "serveShort":
      return SERVE.short.flightTime;
  }
}

function recoveryFor(shotType: ShotType): number {
  switch (shotType) {
    case "longShot":
      return SHOTS.longShot.recovery;
    case "jumpLongShot":
      return SHOTS.jumpLongShot.recovery;
    case "smash":
      return SHOTS.smash.recovery;
    case "jumpSmash":
      return SHOTS.jumpSmash.recovery;
    case "drop":
      return SHOTS.drop.recovery;
    case "drive":
      return SHOTS.drive.recovery;
    case "chanceBall":
      return SHOTS.chanceBall.recovery;
    case "serveLongHigh":
    case "serveShort":
      return 0.1;
  }
}

/**
 * hitterSide가 친 shotType 샷의 목표 지점과 궤적을 만든다.
 * reservation의 lateral(-1..1)/depth(-1..1)로 상대 코트 안 목표를 조준한다.
 * flightTimeMultiplier는 긴 랠리 가속(랠리 10타 이후) 등을 반영한다.
 */
export function planShot(
  hitterSide: PlayerSide,
  hitterPos: Vec3,
  shotType: ShotType,
  reservation: Pick<ShotReservation, "lateral" | "depth">,
  flightTimeMultiplier: number,
  minFlightTimeFloor: number
): PlannedShot {
  const targetSide: PlayerSide = hitterSide === "home" ? "away" : "home";
  const sign = targetSide === "away" ? 1 : -1;

  const [zNear, zFar] = DEPTH_ZONE[shotType];
  const depthT = (reservation.depth + 1) / 2; // -1..1 -> 0..1
  const zoneLerp = zNear + (zFar - zNear) * depthT;
  const z = sign * zoneLerp * COURT.halfLength;

  const lateralClamp = shotType === "serveLongHigh" || shotType === "serveShort" ? 1 - SERVE.safetyMargin / COURT.singlesSideline : 0.92;
  const x = reservation.lateral * COURT.singlesSideline * lateralClamp;

  const target: Vec3 = { x, y: 0, z };
  const start: Vec3 = { x: hitterPos.x, y: HIT_HEIGHT[shotType], z: hitterPos.z };
  const baseFlightTime = flightTimeFor(shotType);
  const flightTime = Math.max(minFlightTimeFloor, baseFlightTime * flightTimeMultiplier);

  const clearHeight = COURT.netHeight + NET_CLEARANCE_MARGIN[shotType];
  const trajectory = solveArcClearingHeight(start, target, flightTime, 0, clearHeight);
  return { shotType, trajectory, target, recovery: recoveryFor(shotType) };
}

export function hitHeightFor(shotType: ShotType): number {
  return HIT_HEIGHT[shotType];
}
