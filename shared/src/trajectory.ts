import { GRAVITY } from "./balance.js";
import type { Vec3 } from "./types.js";

/**
 * 코트 좌표계: x = 좌우(사이드라인 방향), z = 코트 길이 방향(네트가 z=0), y = 높이.
 * home 선수는 z<0 쪽, away 선수는 z>0 쪽에 선다.
 */

export interface Trajectory {
  start: Vec3;
  velocity: Vec3;
  gravity: number;
  flightTime: number;
}

/** start에서 end까지 flightTime(초) 동안 포물선으로 이동하는 초기 속도를 구한다. */
export function solveTrajectory(start: Vec3, end: Vec3, flightTime: number, gravity = GRAVITY): Trajectory {
  const vx = (end.x - start.x) / flightTime;
  const vz = (end.z - start.z) / flightTime;
  // y(t) = y0 + vy*t - 0.5*g*t^2  =>  vy = (end.y - start.y + 0.5*g*t^2) / t
  const vy = (end.y - start.y + 0.5 * gravity * flightTime * flightTime) / flightTime;
  return { start, velocity: { x: vx, y: vy, z: vz }, gravity, flightTime };
}

export function samplePosition(traj: Trajectory, t: number): Vec3 {
  const clamped = Math.max(0, Math.min(t, traj.flightTime));
  return {
    x: traj.start.x + traj.velocity.x * clamped,
    y: traj.start.y + traj.velocity.y * clamped - 0.5 * traj.gravity * clamped * clamped,
    z: traj.start.z + traj.velocity.z * clamped,
  };
}

/** 포물선의 최고 높이 (절대 y 값). */
export function apexHeight(traj: Trajectory): number {
  const tApex = traj.velocity.y / traj.gravity;
  if (tApex <= 0 || tApex >= traj.flightTime) {
    return Math.max(traj.start.y, samplePosition(traj, traj.flightTime).y);
  }
  return samplePosition(traj, tApex).y;
}

/** 궤적이 z=netZ를 지나는 순간의 높이가 netHeight보다 높은지(=네트를 넘는지) 확인한다. */
export function clearsNet(traj: Trajectory, netZ: number, netHeight: number): boolean {
  if (traj.velocity.z === 0) return traj.start.y > netHeight;
  const t = (netZ - traj.start.z) / traj.velocity.z;
  if (t < 0 || t > traj.flightTime) return true; // 이 궤적은 네트를 지나지 않음(서브 등)
  return samplePosition(traj, t).y > netHeight;
}

/** 랠리 가속: 타수에 따라 비행시간에 곱할 배율. */
export function rallySpeedupMultiplier(
  hitCount: number,
  startHitCount: number,
  perHitMultiplier: number,
  minMultiplier: number
): number {
  if (hitCount <= startHitCount) return 1;
  const extraHits = hitCount - startHitCount;
  const mult = Math.pow(perHitMultiplier, extraHits);
  return Math.max(minMultiplier, mult);
}
