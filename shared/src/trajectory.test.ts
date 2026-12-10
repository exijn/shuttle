import { describe, expect, it } from "vitest";
import { apexHeight, clearsNet, samplePosition, solveTrajectory, rallySpeedupMultiplier } from "./trajectory.js";

describe("solveTrajectory", () => {
  it("lands exactly on the target point at flightTime", () => {
    const start = { x: 0, y: 1, z: -6 };
    const end = { x: 1.5, y: 0, z: 5 };
    const traj = solveTrajectory(start, end, 0.9);
    const landing = samplePosition(traj, 0.9);
    expect(landing.x).toBeCloseTo(end.x, 5);
    expect(landing.y).toBeCloseTo(end.y, 5);
    expect(landing.z).toBeCloseTo(end.z, 5);
  });

  it("apex height is above both start and end for a lofted shot", () => {
    const traj = solveTrajectory({ x: 0, y: 1, z: -6 }, { x: 0, y: 1, z: 6 }, 1.0);
    const apex = apexHeight(traj);
    expect(apex).toBeGreaterThan(1);
  });

  it("clearsNet is false for a fast flat drive that can't loft high enough", () => {
    // 드라이브: 낮고 빠르게. 짧은 비행시간 때문에 네트 높이(1.55m)를 못 넘는다.
    const traj = solveTrajectory({ x: 0, y: 0.9, z: -6 }, { x: 0, y: 0.9, z: 6 }, 0.45);
    expect(clearsNet(traj, 0, 1.55)).toBe(false);
  });

  it("clearsNet is true for a lofted shot well above net height", () => {
    const traj = solveTrajectory({ x: 0, y: 1, z: -6 }, { x: 0, y: 1, z: 6 }, 1.0);
    expect(clearsNet(traj, 0, 1.55)).toBe(true);
  });
});

describe("rallySpeedupMultiplier", () => {
  it("stays at 1 before the threshold", () => {
    expect(rallySpeedupMultiplier(5, 10, 0.97, 0.75)).toBe(1);
    expect(rallySpeedupMultiplier(10, 10, 0.97, 0.75)).toBe(1);
  });

  it("decreases past the threshold but never below the floor", () => {
    const m20 = rallySpeedupMultiplier(20, 10, 0.97, 0.75);
    expect(m20).toBeLessThan(1);
    expect(m20).toBeGreaterThanOrEqual(0.75);
    const m1000 = rallySpeedupMultiplier(1000, 10, 0.97, 0.75);
    expect(m1000).toBe(0.75);
  });
});
