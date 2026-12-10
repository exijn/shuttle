import { describe, expect, it } from "vitest";
import { canCounter, isMirrorMatch } from "./skills.js";
import { mulberry32 } from "./rng.js";
import { solveTrajectory } from "./trajectory.js";
import {
  canUseSkill,
  createMatch,
  setSkillPress,
  step,
  type MatchState,
  type SimEvent,
  type SkillLoadout,
} from "./sim.js";
import type { MatchOptions, PlayerSide, SkillId } from "./types.js";

const OPTS: MatchOptions = { targetPoints: 7, deuce: false };

function loadout(picked: SkillLoadout["picked"], overrides: Partial<SkillLoadout> = {}): SkillLoadout {
  return { picked, usedThisSet: {}, comebackCharge: false, comebackGranted: false, ...overrides };
}

function runUntil(
  state: MatchState,
  predicate: (events: SimEvent[], state: MatchState) => boolean,
  dt = 1 / 60,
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

/** away가 home 쪽으로 넉넉히 네트를 넘기는 공을 쳐서, home이 받으려는 상황을 만든다. */
function makeIncomingState(homeSkillPress: SkillId | null, awaySkillPress: SkillId | null = null): MatchState {
  const start = { x: 0, y: 1.0, z: 2 };
  const target = { x: 0, y: 0, z: -2 };
  const trajectory = solveTrajectory(start, target, 1.0);

  let state: MatchState = createMatch(OPTS, "home");
  state = {
    ...state,
    phase: "inRally",
    hitCount: 2,
    shuttle: { pos: start, trajectory, target, elapsed: 0, lastHitter: "away", shotType: "longShot", isServe: false, tNet: null, clearsNetOk: true },
    players: {
      home: { ...state.players.home, pos: { x: 0, z: -2 }, reservation: { shotType: "longShot", lateral: 0, depth: 0, jump: false }, skillPress: homeSkillPress },
      away: { ...state.players.away, pos: { x: 0, z: 2 }, reservation: null, skillPress: awaySkillPress },
    },
  };
  return state;
}

describe("skill category rules", () => {
  it("taiChiMaster only counters power-category skills", () => {
    expect(canCounter("dragonDescent", "taiChiMaster")).toBe(true);
    expect(canCounter("greatWall", "taiChiMaster")).toBe(false);
    expect(canCounter("timeStop", "taiChiMaster")).toBe(false);
  });

  it("isMirrorMatch only true for identical skill ids", () => {
    expect(isMirrorMatch("dragonDescent", "dragonDescent")).toBe(true);
    expect(isMirrorMatch("dragonDescent", "greatWall")).toBe(false);
  });
});

describe("skill use tracking", () => {
  it("a used skill is unusable again unless a comeback charge is available", () => {
    const base = loadout(["dragonDescent", "greatWall"], { usedThisSet: { dragonDescent: true } });
    expect(canUseSkill(base, "dragonDescent")).toBe(false);
    expect(canUseSkill({ ...base, comebackCharge: true }, "dragonDescent")).toBe(true);
    expect(canUseSkill(base, "greatWall")).toBe(true);
  });

  it("a skill not in the picked pair can never be used", () => {
    expect(canUseSkill(loadout(["greatWall", "timeStop"]), "dragonDescent")).toBe(false);
  });
});

describe("dragonDescent (undefended)", () => {
  it("casting it while receiving wins the point instantly for the caster", () => {
    let state = makeIncomingState("dragonDescent");
    state = {
      ...state,
      skills: {
        home: loadout(["dragonDescent", "greatWall"]),
        away: loadout(["timeStop", "taiChiMaster"]),
      },
    };

    const castResult = runUntil(state, (evts) => evts.some((e) => e.type === "skillCast"));
    expect(castResult.events.find((e) => e.type === "skillCast")).toMatchObject({ side: "home", skillId: "dragonDescent" });

    const final = runUntil(castResult.state, (evts) => evts.some((e) => e.type === "rallyEnd"));
    const rallyEnd = final.events.find((e) => e.type === "rallyEnd");
    expect(rallyEnd).toMatchObject({ winner: "home", reason: "skillPoint" });
    expect(final.state.skills.home.usedThisSet.dragonDescent).toBe(true);
  });
});

describe("taiChiMaster counters dragonDescent", () => {
  it("reverses the point to the defender", () => {
    let state = makeIncomingState("dragonDescent");
    state = {
      ...state,
      skills: {
        home: loadout(["dragonDescent", "greatWall"]),
        away: loadout(["timeStop", "taiChiMaster"]),
      },
    };

    const afterCast = runUntil(state, (evts) => evts.some((e) => e.type === "skillCast"));
    // 공격 컷씬이 재생되는 동안 away가 태극권 고수를 예약한다.
    const defending = setSkillPress(afterCast.state, "away", "taiChiMaster");

    const final = runUntil(defending, (evts) => evts.some((e) => e.type === "rallyEnd"));
    const rallyEnd = final.events.find((e) => e.type === "rallyEnd");
    expect(rallyEnd).toMatchObject({ winner: "away", reason: "skillPoint" });
    expect(final.state.skills.away.usedThisSet.taiChiMaster).toBe(true);
  });
});

describe("mirror clash (same skill vs same skill)", () => {
  it("is decided by a seeded 50/50 and is reproducible for a given seed", () => {
    let state = makeIncomingState("dragonDescent");
    state = {
      ...state,
      skills: {
        home: loadout(["dragonDescent", "greatWall"]),
        away: loadout(["dragonDescent", "taiChiMaster"]),
      },
    };

    const afterCast = runUntil(state, (evts) => evts.some((e) => e.type === "skillCast"));
    const seed = (afterCast.events.find((e) => e.type === "skillCast") as { seed: number }).seed;
    const defending = setSkillPress(afterCast.state, "away", "dragonDescent");

    const final = runUntil(defending, (evts) => evts.some((e) => e.type === "rallyEnd"));
    const rallyEnd = final.events.find((e) => e.type === "rallyEnd") as { winner: PlayerSide };

    const expectedHomeWins = mulberry32(seed)() < 0.5;
    expect(rallyEnd.winner).toBe(expectedHomeWins ? "home" : "away");
    // 둘 다 사용 횟수를 소모한다
    expect(final.state.skills.home.usedThisSet.dragonDescent).toBe(true);
    expect(final.state.skills.away.usedThisSet.dragonDescent).toBe(true);
  });
});

describe("greatWall forces faults for the non-owner", () => {
  it("a legal shot from the non-owner still ends in a net fault", () => {
    let state = makeIncomingState(null);
    state = { ...state, greatWall: { side: "home", expiresAt: 1000 } };

    const result = runUntil(state, (evts) => evts.some((e) => e.type === "rallyEnd"));
    const rallyEnd = result.events.find((e) => e.type === "rallyEnd");
    expect(rallyEnd).toMatchObject({ reason: "netFault", winner: "home" });
  });
});

describe("timeStop freezes the target", () => {
  it("the frozen side never moves and the point goes to the caster", () => {
    let state = makeIncomingState(null);
    state = { ...state, timeStop: { side: "home", expiresAt: 1000 } };
    const startPos = { ...state.players.home.pos };

    const result = runUntil(state, (evts) => evts.some((e) => e.type === "rallyEnd"));
    const rallyEnd = result.events.find((e) => e.type === "rallyEnd");
    expect(rallyEnd).toMatchObject({ winner: "away", reason: "unreturned" });
    expect(result.state.players.home.pos).toEqual(startPos);
  });
});
