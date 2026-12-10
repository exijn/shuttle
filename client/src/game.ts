import * as THREE from "three";
import {
  createMatch,
  cpuShouldDecide,
  decideCpuShot,
  mulberry32,
  setReservation,
  step,
  type MatchOptions,
  type MatchState,
  type PlayerSide,
} from "@shuttle/shared";
import { MatchRenderer } from "./renderer.js";
import { InputController, type ShotKey } from "./input.js";
import { APPEARANCES } from "./appearances.js";

const HUMAN: PlayerSide = "home";
const CPU: PlayerSide = "away";

function other(side: PlayerSide): PlayerSide {
  return side === "home" ? "away" : "home";
}

/** CPU 연습 모드: 브라우저 안에서 전체 시뮬레이션을 직접 돌린다. */
export class Game {
  private renderer: MatchRenderer;
  private input = new InputController();
  private rng = mulberry32(Date.now() & 0xffffffff);
  private state: MatchState;
  private hitstopTimer = 0;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, hudParent: HTMLElement) {
    const options: MatchOptions = { targetPoints: 7, deuce: false };
    this.state = createMatch(options, "home");
    this.renderer = new MatchRenderer(scene, camera, hudParent, APPEARANCES[0]!, APPEARANCES[2]!, HUMAN);
  }

  private requestedKeyToShot(key: ShotKey, isServe: boolean): "longShot" | "smash" | "drop" | "drive" | "serveLongHigh" | "serveShort" | null {
    if (isServe) {
      if (key === "w") return "serveLongHigh";
      if (key === "s") return "serveShort";
      return null;
    }
    if (key === "w") return "longShot";
    if (key === "a") return "smash";
    if (key === "s") return "drop";
    if (key === "d") return "drive";
    return null;
  }

  private handleHumanInput(): void {
    const isHumanTurnToServe = this.state.phase === "preServe" && this.state.scoring.server === HUMAN;
    const isHumanTurnToReceive = this.state.phase === "inRally" && other(this.state.shuttle.lastHitter) === HUMAN;
    if (!isHumanTurnToServe && !isHumanTurnToReceive) return;

    const axes = this.input.getAxes();
    const jump = this.input.isJumpHeld();
    const presses = this.input.consumePresses();

    for (const key of presses) {
      const shotType = this.requestedKeyToShot(key, isHumanTurnToServe);
      if (!shotType) continue;
      this.state = setReservation(this.state, HUMAN, { shotType, lateral: axes.lateral, depth: axes.depth, jump });
    }

    const existing = this.state.players[HUMAN].reservation;
    if (existing) {
      this.state = setReservation(this.state, HUMAN, { ...existing, lateral: axes.lateral, depth: axes.depth, jump });
    }
  }

  private handleCpuInput(): void {
    const ctx = { state: this.state, side: CPU, difficulty: "normal" as const };
    if (cpuShouldDecide(ctx)) {
      const reservation = decideCpuShot(ctx, this.rng);
      this.state = setReservation(this.state, CPU, reservation);
    }
  }

  update(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.renderer.sync(this.state, 0);
      return;
    }

    this.handleHumanInput();
    this.handleCpuInput();

    const { state, events } = step(this.state, dt);
    this.state = state;
    if (events.some((e) => e.type === "hit" && (e.shotType === "smash" || e.shotType === "jumpSmash"))) {
      this.hitstopTimer = this.renderer.hitstopDuration;
    }
    this.renderer.applyEvents(events);
    this.renderer.sync(this.state, dt);
  }

  dispose(): void {
    this.input.dispose();
  }
}
