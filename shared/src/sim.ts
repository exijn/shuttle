import {
  COURT,
  HIT,
  MOVEMENT,
  MOVEMENT_BOUNDS_MARGIN,
  POINT_PAUSE_SECONDS,
  RALLY_SPEEDUP,
  SHOT_RULES,
} from "./balance.js";
import { hitHeightFor, planShot } from "./shotPlanner.js";
import { clearsNet, rallySpeedupMultiplier, samplePosition, type Trajectory } from "./trajectory.js";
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

export type RallyPhase = "preServe" | "inRally" | "pointPause" | "matchEnded";

export type SimEvent =
  | { type: "serve"; side: PlayerSide; shotType: ShotType }
  | { type: "hit"; side: PlayerSide; shotType: ShotType }
  | { type: "rallyEnd"; winner: PlayerSide; reason: RallyEndReason }
  | { type: "setEnd"; winner: PlayerSide }
  | { type: "matchEnd"; winner: PlayerSide };

export interface MatchState {
  options: MatchOptions;
  scoring: ScoringState;
  players: Record<PlayerSide, PlayerSimState>;
  shuttle: ShuttleSimState;
  phase: RallyPhase;
  hitCount: number;
  pauseTimer: number;
  goldenPoint: boolean;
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
  return { side, pos: { ...pos }, targetPos: { ...pos }, anim: "idle", recoveryTimer: 0, jumping: false, reservation: null };
}

function parkedShuttle(serverPos: Vec2): ShuttleSimState {
  const pos: Vec3 = { x: serverPos.x, y: 0.9, z: serverPos.z };
  const stillTrajectory: Trajectory = { start: pos, velocity: { x: 0, y: 0, z: 0 }, gravity: 0, flightTime: 1e9 };
  return { pos, trajectory: stillTrajectory, target: pos, elapsed: 0, lastHitter: "home", shotType: "serveLongHigh", isServe: true, tNet: null, clearsNetOk: true };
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
    phase: "preServe",
    hitCount: 0,
    pauseTimer: 0,
    goldenPoint: false,
  };
}

export function setReservation(state: MatchState, side: PlayerSide, reservation: ShotReservation | null): MatchState {
  return {
    ...state,
    players: { ...state.players, [side]: { ...state.players[side], reservation } },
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

const DEFAULT_CHANCE_BALL: ShotReservation = { shotType: "longShot", lateral: 0, depth: -0.2, jump: false };

function resetForNextRally(state: MatchState): MatchState {
  const server = state.scoring.server;
  const { server: serverPos, receiver: receiverPos } = servePositions(server, state.scoring.current[server]);
  return {
    ...state,
    players: {
      home: makePlayer("home", server === "home" ? serverPos : receiverPos),
      away: makePlayer("away", server === "away" ? serverPos : receiverPos),
    },
    shuttle: parkedShuttle(server === "home" ? serverPos : receiverPos),
    phase: "preServe",
    hitCount: 0,
    pauseTimer: 0,
    goldenPoint: isGoldenPoint(state.scoring.current, state.options),
  };
}

function endRally(state: MatchState, winner: PlayerSide, reason: RallyEndReason, events: SimEvent[]): MatchState {
  events.push({ type: "rallyEnd", winner, reason });
  const scoring = applyPoint(state.scoring, winner);
  const setJustEnded = scoring.sets.length > state.scoring.sets.length;
  let next: MatchState = { ...state, scoring, phase: "pointPause", pauseTimer: POINT_PAUSE_SECONDS };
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

export function step(state: MatchState, dt: number): { state: MatchState; events: SimEvent[] } {
  const events: SimEvent[] = [];

  if (state.phase === "matchEnded") {
    return { state, events };
  }

  if (state.phase === "pointPause") {
    const pauseTimer = state.pauseTimer - dt;
    if (pauseTimer <= 0) {
      return { state: resetForNextRally(state), events };
    }
    return { state: { ...state, pauseTimer }, events };
  }

  if (state.phase === "preServe") {
    const serverSide = state.scoring.server;
    const server = state.players[serverSide];
    if (!server.reservation) {
      return { state, events };
    }
    const contactHeight = hitHeightFor(server.reservation.shotType === "serveShort" ? "serveShort" : "serveLongHigh");
    const finalShotType = resolveFinalShotType(server.reservation.shotType, contactHeight, false);
    const shuttle = startFlight(serverSide, server.pos, finalShotType, server.reservation, 1, true);
    events.push({ type: "serve", side: serverSide, shotType: finalShotType });

    const receiverSide = other(serverSide);
    const serverCourt = serviceCourtSide(state.scoring.current[serverSide]);
    const landingPoint: Vec2 = { x: shuttle.target.x, z: shuttle.target.z };
    // 서브는 공을 치는 순간 네트를 넘고 서비스 박스 안에 들어가야 유효하다 — 리시버가 실제로
    // 받아낼 수 있는지와 무관하게, 박스를 벗어났다면 그 즉시 폴트다(실제 배드민턴 규칙과 동일).
    const legalBox = isInServiceBox(landingPoint, receiverSide, serverCourt);
    const next: MatchState = {
      ...state,
      shuttle,
      hitCount: 1,
      phase: "inRally",
      players: {
        ...state.players,
        [serverSide]: { ...server, anim: "serve", reservation: null },
      },
    };
    if (!shuttle.clearsNetOk || !legalBox) {
      const reason: RallyEndReason = !shuttle.clearsNetOk ? "netFault" : "serveFault";
      return { state: endRally(next, receiverSide, reason, events), events };
    }
    return { state: next, events };
  }

  // inRally
  let shuttle = state.shuttle;
  const prevElapsed = shuttle.elapsed;
  let elapsed = prevElapsed + dt;
  const receiverSide = other(shuttle.lastHitter);
  let players = state.players;

  // 1) 네트 실패 체크
  if (!shuttle.clearsNetOk && shuttle.tNet !== null && prevElapsed < shuttle.tNet && elapsed >= shuttle.tNet) {
    const pos = samplePosition(shuttle.trajectory, shuttle.tNet);
    const winner = other(shuttle.lastHitter);
    const finalState: MatchState = { ...state, shuttle: { ...shuttle, pos, elapsed: shuttle.tNet } };
    return { state: endRally(finalState, winner, "netFault", events), events };
  }

  // 2) 자동 이동: 받는 쪽은 착지 지점으로 이동
  const landing: Vec2 = { x: shuttle.target.x, z: shuttle.target.z };
  const receiver = players[receiverSide];
  const moveDist = MOVEMENT.maxRunSpeed * dt;
  const newReceiverPos = moveToward(receiver.pos, landing, moveDist);
  const reachedTarget = Math.hypot(newReceiverPos.x - landing.x, newReceiverPos.z - landing.z) < 0.02;
  players = {
    ...players,
    [receiverSide]: {
      ...receiver,
      pos: newReceiverPos,
      targetPos: landing,
      anim: reachedTarget ? receiver.anim : "run",
    },
  };

  // 3) 타격 판정 (받는 쪽)
  const flightTime = shuttle.trajectory.flightTime;
  const clampedElapsed = Math.min(elapsed, flightTime);
  const shuttlePos = samplePosition(shuttle.trajectory, clampedElapsed);
  const dist = Math.hypot(newReceiverPos.x - shuttlePos.x, newReceiverPos.z - shuttlePos.z);
  const pastEarliestContact = elapsed >= flightTime * HIT.earliestContactFraction;
  const withinReach = dist <= HIT.contactRadius && shuttlePos.y <= HIT.maxReachHeight;

  if (elapsed < flightTime) {
    if (pastEarliestContact && withinReach) {
      const reservation = players[receiverSide].reservation ?? DEFAULT_CHANCE_BALL;
      const finalShotType = resolveFinalShotType(reservation.shotType, shuttlePos.y, reservation.jump);
      const newHitCount = state.hitCount + 1;
      const newShuttle = startFlight(receiverSide, newReceiverPos, finalShotType, reservation, newHitCount, false);
      events.push({ type: "hit", side: receiverSide, shotType: finalShotType });
      const nextPlayers = {
        ...players,
        [receiverSide]: { ...players[receiverSide], anim: animForShot(finalShotType), reservation: null },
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
