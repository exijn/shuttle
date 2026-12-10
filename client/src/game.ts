import * as THREE from "three";
import {
  ALL_SKILL_IDS,
  canCounter,
  canUseSkill,
  createMatch,
  cpuShouldDecide,
  debugForceSkillCast,
  decideCpuShot,
  isMirrorMatch,
  mulberry32,
  setReservation,
  setSkillPick,
  setSkillPress,
  step,
  type MatchOptions,
  type MatchState,
  type PlayerSide,
  type SkillId,
} from "@shuttle/shared";
import { MatchRenderer } from "./renderer.js";
import { InputController, type ShotKey } from "./input.js";
import { APPEARANCES } from "./appearances.js";
import { SkillPickUi } from "./skillPickUi.js";
import { DebugPanel, isDebugMode } from "./debugPanel.js";

const HUMAN: PlayerSide = "home";
const CPU: PlayerSide = "away";

function other(side: PlayerSide): PlayerSide {
  return side === "home" ? "away" : "home";
}

function randomSkillPair(rng: () => number): [SkillId, SkillId] {
  const pool = [...ALL_SKILL_IDS];
  const first = pool.splice(Math.floor(rng() * pool.length), 1)[0]!;
  const second = pool.splice(Math.floor(rng() * pool.length), 1)[0]!;
  return [first, second];
}

/** CPU 연습 모드: 브라우저 안에서 전체 시뮬레이션을 직접 돌린다. */
export class Game {
  private renderer: MatchRenderer;
  private input = new InputController();
  private rng = mulberry32(Date.now() & 0xffffffff);
  private state: MatchState;
  private hitstopTimer = 0;
  private skillPickUi: SkillPickUi;
  private wasPicking = false;
  private cpuPicked = false;
  private debugPanel: DebugPanel | null = null;
  private slowMo = false;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, glRenderer: THREE.WebGLRenderer, hudParent: HTMLElement) {
    const options: MatchOptions = { targetPoints: 7, deuce: false };
    this.state = createMatch(options, "home");
    this.renderer = new MatchRenderer(scene, camera, glRenderer, hudParent, APPEARANCES[0]!, APPEARANCES[2]!, HUMAN);
    this.skillPickUi = new SkillPickUi(hudParent, (picks) => {
      this.state = setSkillPick(this.state, HUMAN, picks);
    });

    if (isDebugMode()) {
      this.debugPanel = new DebugPanel(hudParent, {
        onForceSkill: (side, skillId) => {
          const { state, events } = debugForceSkillCast(this.state, side, skillId);
          this.state = state;
          this.renderer.applyEvents(events);
        },
        onToggleSlowMo: (enabled) => {
          this.slowMo = enabled;
        },
        onToggleHitboxes: (enabled) => {
          this.renderer.setDebugHitboxes(enabled);
        },
      });
    }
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

  private handlePickPhase(): void {
    const picking = this.state.phase === "skillPick";
    if (picking && !this.wasPicking) {
      this.skillPickUi.reset();
      this.cpuPicked = false;
    }
    if (!picking) {
      this.skillPickUi.hide();
      this.wasPicking = picking;
      return;
    }
    this.skillPickUi.update(this.state.pickTimer);
    if (!this.cpuPicked) {
      this.cpuPicked = true;
      this.state = setSkillPick(this.state, CPU, randomSkillPair(this.rng));
    }
    this.wasPicking = picking;
  }

  private handleHumanInput(): void {
    const isHumanTurnToServe = this.state.phase === "preServe" && this.state.scoring.server === HUMAN;
    const isHumanTurnToReceive = this.state.phase === "inRally" && other(this.state.shuttle.lastHitter) === HUMAN;

    if (this.state.phase === "skillCutscene") {
      const cut = this.state.activeCutscene;
      if (cut && cut.stage === "attack" && cut.attackerSide === CPU) {
        const skillKeys = this.input.consumeSkillPresses();
        for (const k of skillKeys) {
          const picked = this.state.skills[HUMAN].picked;
          const skillId = k === "q" ? picked?.[0] : picked?.[1];
          if (skillId) this.state = setSkillPress(this.state, HUMAN, skillId);
        }
      } else {
        this.input.consumeSkillPresses();
      }
    }

    if (!isHumanTurnToServe && !isHumanTurnToReceive) return;

    const axes = this.input.getAxes();
    const jump = this.input.isJumpHeld();
    const presses = this.input.consumePresses();
    const skillKeys = this.input.consumeSkillPresses();

    for (const key of presses) {
      const shotType = this.requestedKeyToShot(key, isHumanTurnToServe);
      if (!shotType) continue;
      this.state = setReservation(this.state, HUMAN, { shotType, lateral: axes.lateral, depth: axes.depth, jump });
    }

    const existing = this.state.players[HUMAN].reservation;
    if (existing) {
      this.state = setReservation(this.state, HUMAN, { ...existing, lateral: axes.lateral, depth: axes.depth, jump });
    }

    for (const k of skillKeys) {
      const picked = this.state.skills[HUMAN].picked;
      const skillId = k === "q" ? picked?.[0] : picked?.[1];
      if (skillId) this.state = setSkillPress(this.state, HUMAN, skillId);
    }
  }

  private handleCpuInput(): void {
    const ctx = { state: this.state, side: CPU, difficulty: "normal" as const };
    if (cpuShouldDecide(ctx)) {
      const reservation = decideCpuShot(ctx, this.rng);
      this.state = setReservation(this.state, CPU, reservation);
      const loadout = this.state.skills[CPU];
      if (loadout.picked && this.rng() < 0.2) {
        const candidate = loadout.picked.find((id) => canUseSkill(loadout, id));
        if (candidate) this.state = setSkillPress(this.state, CPU, candidate);
      }
    }

    if (this.state.phase === "skillCutscene") {
      const cut = this.state.activeCutscene;
      if (cut && cut.stage === "attack" && cut.attackerSide === HUMAN && !this.state.players[CPU].skillPress) {
        const loadout = this.state.skills[CPU];
        const candidate = loadout.picked?.find((id) => canUseSkill(loadout, id) && (canCounter(cut.skillId, id) || isMirrorMatch(cut.skillId, id)));
        if (candidate && this.rng() < 0.08) this.state = setSkillPress(this.state, CPU, candidate);
      }
    }
  }

  isCutscenePlaying(): boolean {
    return this.renderer.isCutscenePlaying();
  }

  renderCutscene(): void {
    this.renderer.renderCutsceneFrame();
  }

  update(dt: number): void {
    this.handlePickPhase();
    const scaledDt = this.slowMo ? dt * 0.3 : dt;

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.renderer.sync(this.state, 0);
      return;
    }

    this.handleHumanInput();
    this.handleCpuInput();

    const { state, events } = step(this.state, scaledDt);
    this.state = state;
    if (events.some((e) => e.type === "hit" && (e.shotType === "smash" || e.shotType === "jumpSmash"))) {
      this.hitstopTimer = this.renderer.hitstopDuration;
    }
    this.renderer.applyEvents(events);
    this.renderer.sync(this.state, scaledDt);
  }

  dispose(): void {
    this.input.dispose();
    this.skillPickUi.remove();
    this.debugPanel?.remove();
  }
}
