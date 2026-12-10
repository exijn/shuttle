import {
  COURT,
  HIT,
  MOVEMENT,
  MOVEMENT_BOUNDS_MARGIN,
  POINT_PAUSE_SECONDS,
  RALLY_SPEEDUP,
  SHOT_RULES,
  SKILLS,
} from "./balance.js";
import { hitHeightFor, planShot } from "./shotPlanner.js";
import { clearsNet, rallySpeedupMultiplier, samplePosition, type Trajectory } from "./trajectory.js";
import { mulberry32 } from "./rng.js";
import { ALL_SKILL_IDS, canCounter, isMirrorMatch } from "./skills.js";
import {
  applyPoint,
  createScoringState,
  isGoldenPoint,
  isInServiceBox,
  isInSinglesCourt,
  isMatchOver,
  serviceCourtSide,
  type ScoringState,
} from "./rules.js";
import type {
  MatchOptions,
  PlayerAnim,
  PlayerSide,
  RallyEndReason,
  RequestedShotKey,
  ShotReservation,
  ShotType,
  SkillId,
  Vec2,
  Vec3,
} from "./types.js";

export interface PlayerSimState {
  side: PlayerSide;
  pos: Vec2;
  targetPos: Vec2;
  anim: PlayerAnim;
  recoveryTimer: number;
  jumping: boolean;
  reservation: ShotReservation | null;
  skillPress: SkillId | null;
}

export interface ShuttleSimState {
  pos: Vec3;
  trajectory: Trajectory;
  target: Vec3;
  elapsed: number;
  lastHitter: PlayerSide;
  shotType: ShotType;
  isServe: boolean;
  tNet: number | null;
  clearsNetOk: boolean;
}

export interface SkillLoadout {
  picked: [SkillId, SkillId] | null;
  usedThisSet: Partial<Record<SkillId, boolean>>;
  comebackCharge: boolean;
  comebackGranted: boolean;
}

export type CutsceneStage = "attack" | "chain";

export interface PendingShot {
  hitterSide: PlayerSide;
  hitterPos: Vec2;
  reservation: ShotReservation;
  hitCountAfter: number;
}

export interface ActiveCutscene {
  seed: number;
  attackerSide: PlayerSide;
  skillId: SkillId;
  stage: CutsceneStage;
  elapsed: number;
  duration: number;
  defenderSkillId: SkillId | null;
  isMirror: boolean;
  pendingShot: PendingShot;
}

export interface BuffWindow {
  side: PlayerSide;
  expiresAt: number;
}

export type RallyPhase = "skillPick" | "preServe" | "inRally" | "skillCutscene" | "pointPause" | "matchEnded";

export type SimEvent =
  | { type: "serve"; side: PlayerSide; shotType: ShotType }
  | { type: "hit"; side: PlayerSide; shotType: ShotType }
  | { type: "rallyEnd"; winner: PlayerSide; reason: RallyEndReason }
  | { type: "setEnd"; winner: PlayerSide }
  | { type: "matchEnd"; winner: PlayerSide }
  | { type: "skillCast"; side: PlayerSide; skillId: SkillId; seed: number; isChain: boolean }
  | { type: "skillResolved"; winnerSide: PlayerSide; skillId: SkillId };

export interface MatchState {
  options: MatchOptions;
  scoring: ScoringState;
  players: Record<PlayerSide, PlayerSimState>;
  shuttle: ShuttleSimState;
  phase: RallyPhase;
  hitCount: number;
  pauseTimer: number;
  goldenPoint: boolean;
  simClock: number;
  skillSeedCounter: number;
  pickTimer: number;
  pendingRepick: boolean;
  skills: Record<PlayerSide, SkillLoadout>;
  activeCutscene: ActiveCutscene | null;
  greatWall: BuffWindow | null;
  timeStop: BuffWindow | null;
}

function other(side: PlayerSide): PlayerSide {
  return side === "home" ? "away" : "home";
}

function servePositions(serverSide: PlayerSide, serverScore: number): { server: Vec2; receiver: Vec2 } {
  const court = serviceCourtSide(serverScore);
  const serverXSign = court === "right" ? 1 : -1;
  const receiverXSign = -serverXSign;
  return {
    server: { x: serverXSign * COURT.singlesSideline * 0.5, z: serverSide === "home" ? -COURT.halfLength * 0.5 : COURT.halfLength * 0.5 },
    receiver: { x: receiverXSign * COURT.singlesSideline * 0.5, z: serverSide === "home" ? COURT.halfLength * 0.5 : -COURT.halfLength * 0.5 },
  };
}

function makePlayer(side: PlayerSide, pos: Vec2): PlayerSimState {
  return { side, pos: { ...pos }, targetPos: { ...pos }, anim: "idle", recoveryTimer: 0, jumping: false, reservation: null, skillPress: null };
}

function parkedShuttle(serverPos: Vec2): ShuttleSimState {
  const pos: Vec3 = { x: serverPos.x, y: 0.9, z: serverPos.z };
  const stillTrajectory: Trajectory = { start: pos, velocity: { x: 0, y: 0, z: 0 }, gravity: 0, flightTime: 1e9 };
  return { pos, trajectory: stillTrajectory, target: pos, elapsed: 0, lastHitter: "home", shotType: "serveLongHigh", isServe: true, tNet: null, clearsNetOk: true };
}

function freshLoadout(): SkillLoadout {
  return { picked: null, usedThisSet: {}, comebackCharge: false, comebackGranted: false };
}

export function canUseSkill(loadout: SkillLoadout, skillId: SkillId): boolean {
  if (!loadout.picked || !loadout.picked.includes(skillId)) return false;
  const used = loadout.usedThisSet[skillId] === true;
  return !used || loadout.comebackCharge;
}

function spendUse(skills: Record<PlayerSide, SkillLoadout>, side: PlayerSide, skillId: SkillId): Record<PlayerSide, SkillLoadout> {
  const loadout = skills[side];
  const alreadyUsed = loadout.usedThisSet[skillId] === true;
  const next: SkillLoadout = {
    ...loadout,
    usedThisSet: { ...loadout.usedThisSet, [skillId]: true },
    comebackCharge: alreadyUsed ? false : loadout.comebackCharge,
  };
  return { ...skills, [side]: next };
}

function maybeGrantComeback(skills: Record<PlayerSide, SkillLoadout>, projected: Record<PlayerSide, number>): Record<PlayerSide, SkillLoadout> {
  let next = skills;
  for (const side of ["home", "away"] as PlayerSide[]) {
    const opp = other(side);
    const deficit = projected[opp] - projected[side];
    const loadout = next[side];
    if (deficit >= SKILLS.comebackDeficit && !loadout.comebackGranted) {
      next = { ...next, [side]: { ...loadout, comebackCharge: true, comebackGranted: true } };
    }
  }
  return next;
}

export function createMatch(options: MatchOptions, firstServer: PlayerSide): MatchState {
  const scoring = createScoringState(options, firstServer);
  const { server, receiver } = servePositions(firstServer, scoring.current[firstServer]);
  return {
    options,
    scoring,
    players: {
      home: makePlayer("home", firstServer === "home" ? server : receiver),
      away: makePlayer("away", firstServer === "away" ? server : receiver),
    },
    shuttle: parkedShuttle(firstServer === "home" ? server : receiver),
    phase: "skillPick",
    hitCount: 0,
    pauseTimer: 0,
    goldenPoint: false,
    simClock: 0,
    skillSeedCounter: 0,
    pickTimer: SKILLS.pickPhaseSeconds,
    pendingRepick: false,
    skills: { home: freshLoadout(), away: freshLoadout() },
    activeCutscene: null,
    greatWall: null,
    timeStop: null,
  };
}

export function setReservation(state: MatchState, side: PlayerSide, reservation: ShotReservation | null): MatchState {
  return {
    ...state,
    players: { ...state.players, [side]: { ...state.players[side], reservation } },
  };
}

export function setSkillPress(state: MatchState, side: PlayerSide, skillId: SkillId | null): MatchState {
  return {
    ...state,
    players: { ...state.players, [side]: { ...state.players[side], skillPress: skillId } },
  };
}

export function setSkillPick(state: MatchState, side: PlayerSide, picks: [SkillId, SkillId]): MatchState {
  return {
    ...state,
    skills: { ...state.skills, [side]: { picked: picks, usedThisSet: {}, comebackCharge: false, comebackGranted: false } },
  };
}

function resolveFinalShotType(requested: RequestedShotKey, contactHeight: number, jump: boolean): ShotType {
  if (requested === "serveLongHigh" || requested === "serveShort") return requested;
  if (requested === "smash") {
    if (contactHeight < SHOT_RULES.smashMinHeight) return "drive";
    return jump ? "jumpSmash" : "smash";
  }
  if (requested === "longShot") {
    return jump ? "jumpLongShot" : "longShot";
  }
  return requested; // drop | drive
}

function clampToBounds(pos: Vec2): Vec2 {
  const maxX = COURT.singlesSideline + MOVEMENT_BOUNDS_MARGIN;
  const maxZ = COURT.halfLength + MOVEMENT_BOUNDS_MARGIN;
  return { x: Math.max(-maxX, Math.min(maxX, pos.x)), z: Math.max(-maxZ, Math.min(maxZ, pos.z)) };
}

function moveToward(pos: Vec2, target: Vec2, maxDist: number): Vec2 {
  const dx = target.x - pos.x;
  const dz = target.z - pos.z;
  const dist = Math.hypot(dx, dz);
  if (dist <= maxDist || dist === 0) return { ...target };
  const t = maxDist / dist;
  return clampToBounds({ x: pos.x + dx * t, z: pos.z + dz * t });
}

function animForShot(shotType: ShotType): PlayerAnim {
  switch (shotType) {
    case "smash":
      return "smash";
    case "jumpSmash":
      return "jumpSmash";
    case "drop":
      return "drop";
    case "drive":
      return "drive";
    case "serveLongHigh":
    case "serveShort":
      return "serve";
    case "longShot":
    case "jumpLongShot":
    case "chanceBall":
      return "forehand";
  }
}

function startFlight(
  hitterSide: PlayerSide,
  hitterPos: Vec2,
  finalShotType: ShotType,
  reservation: Pick<ShotReservation, "lateral" | "depth">,
  hitCountAfter: number,
  isServe: boolean
): ShuttleSimState {
  const mult = rallySpeedupMultiplier(hitCountAfter, RALLY_SPEEDUP.startHitCount, RALLY_SPEEDUP.perHitMultiplier, RALLY_SPEEDUP.minMultiplier);
  const planned = planShot(hitterSide, { x: hitterPos.x, y: 0, z: hitterPos.z }, finalShotType, reservation, mult, RALLY_SPEEDUP.minFlightTimeFloor);
  const netZ = 0;
  const willCrossNet = Math.sign(planned.trajectory.start.z) !== Math.sign(planned.target.z);
  const tNet = willCrossNet && planned.trajectory.velocity.z !== 0 ? (netZ - planned.trajectory.start.z) / planned.trajectory.velocity.z : null;
  const clearsNetOk = tNet === null ? true : clearsNet(planned.trajectory, netZ, COURT.netHeight);
  return {
    pos: planned.trajectory.start,
    trajectory: planned.trajectory,
    target: planned.target,
    elapsed: 0,
    lastHitter: hitterSide,
    shotType: finalShotType,
    isServe,
    tNet,
    clearsNetOk,
  };
}

/** 만리장성이 떠 있으면, 성벽 주인이 아닌 쪽의 샷은 무조건 네트에 걸린다. */
function startFlightWithBuffs(
  state: MatchState,
  hitterSide: PlayerSide,
  hitterPos: Vec2,
  finalShotType: ShotType,
  reservation: Pick<ShotReservation, "lateral" | "depth">,
  hitCountAfter: number,
  isServe: boolean
): ShuttleSimState {
  const shuttle = startFlight(hitterSide, hitterPos, finalShotType, reservation, hitCountAfter, isServe);
  const wall = state.greatWall;
  if (wall && wall.side !== hitterSide && state.simClock < wall.expiresAt) {
    return { ...shuttle, clearsNetOk: false };
  }
  return shuttle;
}

const DEFAULT_CHANCE_BALL: ShotReservation = { shotType: "longShot", lateral: 0, depth: -0.2, jump: false };

function resetForNextRally(state: MatchState): MatchState {
  const server = state.scoring.server;
  const { server: serverPos, receiver: receiverPos } = servePositions(server, state.scoring.current[server]);
  const base: MatchState = {
    ...state,
    players: {
      home: makePlayer("home", server === "home" ? serverPos : receiverPos),
      away: makePlayer("away", server === "away" ? serverPos : receiverPos),
    },
    shuttle: parkedShuttle(server === "home" ? serverPos : receiverPos),
    hitCount: 0,
    pauseTimer: 0,
    goldenPoint: isGoldenPoint(state.scoring.current, state.options),
    activeCutscene: null,
  };
  if (state.pendingRepick) {
    return {
      ...base,
      phase: "skillPick",
      pickTimer: SKILLS.pickPhaseSeconds,
      pendingRepick: false,
      skills: { home: freshLoadout(), away: freshLoadout() },
    };
  }
  return { ...base, phase: "preServe" };
}

function endRally(state: MatchState, winner: PlayerSide, reason: RallyEndReason, events: SimEvent[]): MatchState {
  events.push({ type: "rallyEnd", winner, reason });
  const projectedHome = state.scoring.current.home + (winner === "home" ? 1 : 0);
  const projectedAway = state.scoring.current.away + (winner === "away" ? 1 : 0);
  const skills = maybeGrantComeback(state.skills, { home: projectedHome, away: projectedAway });
  const scoring = applyPoint(state.scoring, winner);
  const setJustEnded = scoring.sets.length > state.scoring.sets.length;
  let next: MatchState = { ...state, scoring, skills, phase: "pointPause", pauseTimer: POINT_PAUSE_SECONDS, pendingRepick: setJustEnded };
  if (setJustEnded) {
    events.push({ type: "setEnd", winner });
    const matchWinner = isMatchOver(scoring);
    if (matchWinner) {
      events.push({ type: "matchEnd", winner: matchWinner });
      next = { ...next, phase: "matchEnded" };
      return next;
    }
  }
  return next;
}

function beginSkillCutscene(state: MatchState, attackerSide: PlayerSide, skillId: SkillId, pendingShot: PendingShot, events: SimEvent[]): MatchState {
  const seed = state.skillSeedCounter;
  const skills = spendUse(state.skills, attackerSide, skillId);
  const cutscene: ActiveCutscene = {
    seed,
    attackerSide,
    skillId,
    stage: "attack",
    elapsed: 0,
    duration: SKILLS.cutsceneDurationSeconds,
    defenderSkillId: null,
    isMirror: false,
    pendingShot,
  };
  events.push({ type: "skillCast", side: attackerSide, skillId, seed, isChain: false });
  const players = { ...state.players, [attackerSide]: { ...state.players[attackerSide], skillPress: null, reservation: null } };
  return { ...state, phase: "skillCutscene", activeCutscene: cutscene, players, skills, skillSeedCounter: seed + 1, hitCount: pendingShot.hitCountAfter };
}

function resolveCutsceneOutcome(state: MatchState, events: SimEvent[]): MatchState {
  const cut = state.activeCutscene!;
  let effectSide: PlayerSide;

  if (cut.stage === "attack") {
    effectSide = cut.attackerSide;
  } else if (cut.isMirror) {
    const rng = mulberry32(cut.seed);
    effectSide = rng() < 0.5 ? cut.attackerSide : other(cut.attackerSide);
  } else {
    effectSide = other(cut.attackerSide); // 진짜 수비 성공 — 수비자가 결과를 가져간다
  }

  events.push({ type: "skillResolved", winnerSide: effectSide, skillId: cut.skillId });
  const baseState: MatchState = { ...state, activeCutscene: null };

  if (cut.skillId === "dragonDescent") {
    return endRally(baseState, effectSide, "skillPoint", events);
  }

  let next = baseState;
  if (cut.skillId === "greatWall") {
    next = { ...next, greatWall: { side: effectSide, expiresAt: state.simClock + 10 } };
  } else if (cut.skillId === "timeStop") {
    next = { ...next, timeStop: { side: other(effectSide), expiresAt: state.simClock + 3 } };
  }

  const { hitterSide, hitterPos, reservation, hitCountAfter } = cut.pendingShot;
  const finalShotType = resolveFinalShotType(reservation.shotType, 2.0, reservation.jump);
  const newShuttle = startFlightWithBuffs(next, hitterSide, hitterPos, finalShotType, reservation, hitCountAfter, false);
  events.push({ type: "hit", side: hitterSide, shotType: finalShotType });
  return { ...next, phase: "inRally", shuttle: newShuttle, hitCount: hitCountAfter };
}

export function step(state0: MatchState, dt: number): { state: MatchState; events: SimEvent[] } {
  const events: SimEvent[] = [];
  const state = { ...state0, simClock: state0.simClock + dt };

  if (state.phase === "matchEnded") {
    return { state, events };
  }

  if (state.phase === "skillPick") {
    const pickTimer = state.pickTimer - dt;
    const bothPicked = state.skills.home.picked !== null && state.skills.away.picked !== null;
    if (bothPicked || pickTimer <= 0) {
      const skills = { ...state.skills };
      for (const side of ["home", "away"] as PlayerSide[]) {
        if (!skills[side].picked) {
          skills[side] = { ...skills[side], picked: [ALL_SKILL_IDS[0]!, ALL_SKILL_IDS[1]!] };
        }
      }
      return { state: { ...state, skills, phase: "preServe", pickTimer: 0 }, events };
    }
    return { state: { ...state, pickTimer }, events };
  }

  if (state.phase === "pointPause") {
    const pauseTimer = state.pauseTimer - dt;
    if (pauseTimer <= 0) {
      return { state: resetForNextRally(state), events };
    }
    return { state: { ...state, pauseTimer }, events };
  }

  if (state.phase === "skillCutscene") {
    const cut = state.activeCutscene!;
    const elapsed = cut.elapsed + dt;
    let defenderSkillId = cut.defenderSkillId;
    let skills = state.skills;
    let players = state.players;

    if (cut.stage === "attack" && defenderSkillId === null) {
      const defenderSide = other(cut.attackerSide);
      const pressed = players[defenderSide].skillPress;
      if (pressed) {
        const loadout = skills[defenderSide];
        const valid = canUseSkill(loadout, pressed) && (canCounter(cut.skillId, pressed) || isMirrorMatch(cut.skillId, pressed));
        if (valid) defenderSkillId = pressed;
        players = { ...players, [defenderSide]: { ...players[defenderSide], skillPress: null } };
      }
    }

    const cutUpdated: ActiveCutscene = { ...cut, elapsed, defenderSkillId };

    if (elapsed < cutUpdated.duration) {
      return { state: { ...state, activeCutscene: cutUpdated, players, skills }, events };
    }

    if (cutUpdated.stage === "attack" && defenderSkillId) {
      const defenderSide = other(cut.attackerSide);
      const isMirror = isMirrorMatch(cut.skillId, defenderSkillId);
      skills = spendUse(skills, defenderSide, defenderSkillId);
      const chained: ActiveCutscene = { ...cutUpdated, stage: "chain", elapsed: 0, duration: SKILLS.cutsceneDurationSeconds, isMirror };
      events.push({ type: "skillCast", side: defenderSide, skillId: defenderSkillId, seed: cut.seed, isChain: true });
      return { state: { ...state, activeCutscene: chained, players, skills }, events };
    }

    return { state: resolveCutsceneOutcome({ ...state, activeCutscene: cutUpdated, players, skills }, events), events };
  }

  if (state.phase === "preServe") {
    const serverSide = state.scoring.server;
    const server = state.players[serverSide];

    if (server.skillPress && canUseSkill(state.skills[serverSide], server.skillPress) && server.reservation) {
      const pendingShot: PendingShot = { hitterSide: serverSide, hitterPos: server.pos, reservation: server.reservation, hitCountAfter: 1 };
      return { state: beginSkillCutscene(state, serverSide, server.skillPress, pendingShot, events), events };
    }

    if (!server.reservation) {
      return { state, events };
    }
    const contactHeight = hitHeightFor(server.reservation.shotType === "serveShort" ? "serveShort" : "serveLongHigh");
    const finalShotType = resolveFinalShotType(server.reservation.shotType, contactHeight, false);
    const shuttle = startFlightWithBuffs(state, serverSide, server.pos, finalShotType, server.reservation, 1, true);
    events.push({ type: "serve", side: serverSide, shotType: finalShotType });

    const receiverSide = other(serverSide);
    const serverCourt = serviceCourtSide(state.scoring.current[serverSide]);
    const landingPoint: Vec2 = { x: shuttle.target.x, z: shuttle.target.z };
    const legalBox = isInServiceBox(landingPoint, receiverSide, serverCourt);
    const next: MatchState = {
      ...state,
      shuttle,
      hitCount: 1,
      phase: "inRally",
      players: {
        ...state.players,
        [serverSide]: { ...server, anim: "serve", reservation: null, skillPress: null },
      },
    };
    if (!shuttle.clearsNetOk || !legalBox) {
      const reason: RallyEndReason = !shuttle.clearsNetOk ? "netFault" : "serveFault";
      return { state: endRally(next, receiverSide, reason, events), events };
    }
    return { state: next, events };
  }

  // inRally
  const shuttle = state.shuttle;
  const prevElapsed = shuttle.elapsed;
  const elapsed = prevElapsed + dt;
  const receiverSide = other(shuttle.lastHitter);
  let players = state.players;

  // 1) 네트 실패 체크
  if (!shuttle.clearsNetOk && shuttle.tNet !== null && prevElapsed < shuttle.tNet && elapsed >= shuttle.tNet) {
    const pos = samplePosition(shuttle.trajectory, shuttle.tNet);
    const winner = other(shuttle.lastHitter);
    const finalState: MatchState = { ...state, shuttle: { ...shuttle, pos, elapsed: shuttle.tNet } };
    return { state: endRally(finalState, winner, "netFault", events), events };
  }

  // 2) 자동 이동: 받는 쪽은 착지 지점으로 이동 (시공정지에 걸린 쪽은 못 움직인다)
  const frozen = state.timeStop !== null && state.timeStop.side === receiverSide && state.simClock < state.timeStop.expiresAt;
  const landing: Vec2 = { x: shuttle.target.x, z: shuttle.target.z };
  const receiver = players[receiverSide];
  const moveDist = frozen ? 0 : MOVEMENT.maxRunSpeed * dt;
  const newReceiverPos = moveToward(receiver.pos, landing, moveDist);
  const reachedTarget = Math.hypot(newReceiverPos.x - landing.x, newReceiverPos.z - landing.z) < 0.02;
  players = {
    ...players,
    [receiverSide]: {
      ...receiver,
      pos: newReceiverPos,
      targetPos: landing,
      anim: frozen ? "stun" : reachedTarget ? receiver.anim : "run",
    },
  };

  // 3) 타격 판정 (받는 쪽) — 시공정지에 걸린 쪽은 받을 수 없다
  const flightTime = shuttle.trajectory.flightTime;
  const clampedElapsed = Math.min(elapsed, flightTime);
  const shuttlePos = samplePosition(shuttle.trajectory, clampedElapsed);
  const dist = Math.hypot(newReceiverPos.x - shuttlePos.x, newReceiverPos.z - shuttlePos.z);
  const pastEarliestContact = elapsed >= flightTime * HIT.earliestContactFraction;
  const withinReach = !frozen && dist <= HIT.contactRadius && shuttlePos.y <= HIT.maxReachHeight;

  if (elapsed < flightTime) {
    if (pastEarliestContact && withinReach) {
      const receiverPlayer = players[receiverSide];
      const reservation = receiverPlayer.reservation ?? DEFAULT_CHANCE_BALL;

      if (receiverPlayer.skillPress && canUseSkill(state.skills[receiverSide], receiverPlayer.skillPress)) {
        const newHitCount = state.hitCount + 1;
        const pendingShot: PendingShot = { hitterSide: receiverSide, hitterPos: newReceiverPos, reservation, hitCountAfter: newHitCount };
        const withPlayers: MatchState = { ...state, players };
        return { state: beginSkillCutscene(withPlayers, receiverSide, receiverPlayer.skillPress, pendingShot, events), events };
      }

      const finalShotType = resolveFinalShotType(reservation.shotType, shuttlePos.y, reservation.jump);
      const newHitCount = state.hitCount + 1;
      const newShuttle = startFlightWithBuffs(state, receiverSide, newReceiverPos, finalShotType, reservation, newHitCount, false);
      events.push({ type: "hit", side: receiverSide, shotType: finalShotType });
      const nextPlayers = {
        ...players,
        [receiverSide]: { ...players[receiverSide], anim: animForShot(finalShotType), reservation: null, skillPress: null },
      };
      return {
        state: { ...state, shuttle: newShuttle, players: nextPlayers, hitCount: newHitCount },
        events,
      };
    }

    return { state: { ...state, shuttle: { ...shuttle, pos: shuttlePos, elapsed }, players }, events };
  }

  // 4) 착지 — 아무도 못 받음
  const landingPoint: Vec2 = { x: shuttlePos.x, z: shuttlePos.z };
  const validArea = shuttle.isServe
    ? isInServiceBox(landingPoint, receiverSide, serviceCourtSide(state.scoring.current[shuttle.lastHitter]))
    : isInSinglesCourt(landingPoint);

  const winner = validArea ? shuttle.lastHitter : other(shuttle.lastHitter);
  const reason: RallyEndReason = validArea ? "unreturned" : shuttle.isServe ? "serveFault" : "landedOut";
  const finalState: MatchState = { ...state, shuttle: { ...shuttle, pos: shuttlePos, elapsed: flightTime }, players };
  return { state: endRally(finalState, winner, reason, events), events };
}

/**
 * 디버그 전용: 정상적인 판정 조건(차례/보유 횟수 등)을 무시하고 side가 skillId를 즉시 발동한다.
 * `?debug` 패널에서만 사용한다.
 */
export function debugForceSkillCast(state: MatchState, side: PlayerSide, skillId: SkillId): { state: MatchState; events: SimEvent[] } {
  const events: SimEvent[] = [];
  const reservation: ShotReservation = state.players[side].reservation ?? { shotType: "longShot", lateral: 0, depth: 0.3, jump: false };
  const pendingShot: PendingShot = { hitterSide: side, hitterPos: state.players[side].pos, reservation, hitCountAfter: state.hitCount + 1 };
  const next = beginSkillCutscene({ ...state, phase: "inRally" }, side, skillId, pendingShot, events);
  return { state: next, events };
}
