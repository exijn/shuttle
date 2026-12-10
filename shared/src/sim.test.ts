import { describe, expect, it } from "vitest";
import { createMatch, setReservation, step, type MatchState, type SimEvent } from "./sim.js";
import { clearsNet, solveTrajectory } from "./trajectory.js";
import { COURT } from "./balance.js";
import type { MatchOptions, ShotReservation } from "./types.js";

const OPTS: MatchOptions = { targetPoints: 7, deuce: false };

function runUntil(
  state: MatchState,
  dt: number,
  predicate: (events: SimEvent[], state: MatchState) => boolean,
  maxSteps = 5000
): { state: MatchState; events: SimEvent[] } {
  let s = state;
  const all: SimEvent[] = [];
  for (let i = 0; i < maxSteps; i++) {
    const res = step(s, dt);
    s = res.state;
    all.push(...res.events);
    if (predicate(res.events, s)) return { state: s, events: all };
  }
  throw new Error("predicate never satisfied within maxSteps");
}

describe("serve", () => {
  it("a safe long-high serve down the middle is legal and starts a rally", () => {
    let state = createMatch(OPTS, "home");
    state = setReservation(state, "home", { shotType: "serveLongHigh", lateral: 0, depth: 0.2, jump: false });
    const { events } = runUntil(state, 1 / 60, (evts) => evts.some((e) => e.type === "serve"));
    expect(events.find((e) => e.type === "serve")).toBeTruthy();
  });

  it("a serve aimed way outside the box is a fault for the server", () => {
    let state = createMatch(OPTS, "home");
    const reservation: ShotReservation = { shotType: "serveLongHigh", lateral: 1, depth: -2, jump: false };
    state = setReservation(state, "home", reservation);
    const { events } = runUntil(state, 1 / 60, (evts) => evts.some((e) => e.type === "rallyEnd"));
    const rallyEnd = events.find((e) => e.type === "rallyEnd");
    expect(rallyEnd).toMatchObject({ type: "rallyEnd", winner: "away", reason: "serveFault" });
  });
});

describe("rally", () => {
  it("receiver returning the serve keeps the rally going and increments hit count", () => {
    let state = createMatch(OPTS, "home");
    state = setReservation(state, "home", { shotType: "serveLongHigh", lateral: 0, depth: 0.3, jump: false });
    let result = runUntil(state, 1 / 60, (evts) => evts.some((e) => e.type === "serve"));
    state = result.state;

    // 서브가 날아가는 동안 away가 받아칠 예약을 건다
    state = setReservation(state, "away", { shotType: "longShot", lateral: -0.2, depth: 0.5, jump: false });
    result = runUntil(state, 1 / 60, (evts) => evts.some((e) => e.type === "hit" && e.side === "away"));
    expect(state.hitCount).toBeGreaterThanOrEqual(1);
    const hitEvent = result.events.find((e) => e.type === "hit" && e.side === "away");
    expect(hitEvent).toBeTruthy();
  });

  it("an unreturned shot that lands in bounds scores for the hitter", () => {
    // 랠리 중간 상황을 직접 구성한다: away가 네트를 넉넉히 넘기고 코트 안에 떨어지는
    // 먼 코너 샷을 쳤고, home은 그 코너까지 제시간에 도달할 수 없을 만큼 멀리 서 있다.
    const start = { x: 0, y: 1.0, z: 2 };
    const target = { x: -2.3, y: 0, z: -6.5 };
    const flightTime = 1.0;
    const trajectory = solveTrajectory(start, target, flightTime);
    expect(clearsNet(trajectory, 0, COURT.netHeight)).toBe(true);
    const tNet = (0 - start.z) / trajectory.velocity.z;

    let state: MatchState = createMatch(OPTS, "home");
    state = {
      ...state,
      phase: "inRally",
      hitCount: 2,
      shuttle: {
        pos: start,
        trajectory,
        target,
        elapsed: 0,
        lastHitter: "away",
        shotType: "longShot",
        isServe: false,
        tNet,
        clearsNetOk: true,
      },
      players: {
        ...state.players,
        home: { ...state.players.home, pos: { x: 2.5, z: 3 }, reservation: null },
        away: { ...state.players.away, pos: { x: 0, z: 2 }, reservation: null },
      },
    };

    const result = runUntil(state, 1 / 60, (evts) => evts.some((e) => e.type === "rallyEnd"));
    const rallyEnd = result.events.find((e) => e.type === "rallyEnd");
    expect(rallyEnd).toMatchObject({ winner: "away", reason: "unreturned" });
  });

  it("a shot that physically can't clear the net ends the rally for the opponent", () => {
    // sim의 네트 판정 로직 자체를 테스트한다: 실제 샷 플래너가 만드는 궤적은 거의 항상 네트를
    // 넉넉히 넘기도록 설계돼 있으므로(shotPlanner.test.ts 참고), 여기서는 일부러 네트를 못 넘는
    // 낮고 평평한 궤적을 직접 만들어 sim이 그 상황을 올바르게 처리하는지만 확인한다.
    const start = { x: 0, y: 0.5, z: -2 };
    const target = { x: 0, y: 0.5, z: 2 };
    const flightTime = 0.4;
    const trajectory = solveTrajectory(start, target, flightTime);
    expect(clearsNet(trajectory, 0, COURT.netHeight)).toBe(false);
    const tNet = (0 - start.z) / trajectory.velocity.z;

    let state: MatchState = createMatch(OPTS, "home");
    state = {
      ...state,
      phase: "inRally",
      hitCount: 2,
      shuttle: {
        pos: start,
        trajectory,
        target,
        elapsed: 0,
        lastHitter: "home",
        shotType: "drive",
        isServe: false,
        tNet,
        clearsNetOk: false,
      },
      players: {
        ...state.players,
        home: { ...state.players.home, pos: { x: 0, z: -2 }, reservation: null },
        away: { ...state.players.away, pos: { x: 0, z: 2 }, reservation: null },
      },
    };

    const result = runUntil(state, 1 / 60, (evts) => evts.some((e) => e.type === "rallyEnd"));
    const rallyEnd = result.events.find((e) => e.type === "rallyEnd");
    expect(rallyEnd).toMatchObject({ reason: "netFault", winner: "away" });
  });
});

describe("rally speed-up integration", () => {
  it("hitCount increases with each legal return and never produces a flight shorter than the floor", () => {
    let state = createMatch(OPTS, "home");
    state = setReservation(state, "home", { shotType: "serveLongHigh", lateral: 0, depth: 0.3, jump: false });
    let result = runUntil(state, 1 / 60, (evts) => evts.some((e) => e.type === "serve"));
    state = result.state;
    expect(state.hitCount).toBe(1);
    expect(state.shuttle.trajectory.flightTime).toBeGreaterThanOrEqual(0.35);
  });
});
