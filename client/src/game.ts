import * as THREE from "three";
import {
  HIT,
  createMatch,
  cpuShouldDecide,
  decideCpuShot,
  mulberry32,
  setReservation,
  step,
  type MatchOptions,
  type MatchState,
  type PlayerAnim,
  type PlayerSide,
  type SimEvent,
} from "@shuttle/shared";
import { createCharacter, type CharacterRig } from "./character.js";
import { ShuttlecockView } from "./shuttlecock.js";
import { InputController, type ShotKey } from "./input.js";
import { SfxEngine } from "./audio.js";
import { Hud } from "./hud.js";
import { APPEARANCES } from "./appearances.js";

const HUMAN: PlayerSide = "home";
const CPU: PlayerSide = "away";

function other(side: PlayerSide): PlayerSide {
  return side === "home" ? "away" : "home";
}

export class Game {
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private characters: Record<PlayerSide, CharacterRig>;
  private shuttleView = new ShuttlecockView();
  private landingMarker: THREE.Mesh;
  private input = new InputController();
  private sfx = new SfxEngine();
  private hud: Hud;
  private rng = mulberry32(Date.now() & 0xffffffff);

  private state: MatchState;
  private animClock: Record<PlayerSide, { anim: PlayerAnim; t: number }> = {
    home: { anim: "idle", t: 0 },
    away: { anim: "idle", t: 0 },
  };
  private idleTime = 0;
  private hitstopTimer = 0;
  private shakeTimer = 0;
  private baseCameraPos: THREE.Vector3;

  constructor(scene: THREE.Scene, camera: THREE.PerspectiveCamera, hudParent: HTMLElement) {
    this.scene = scene;
    this.camera = camera;
    this.baseCameraPos = camera.position.clone();

    const options: MatchOptions = { targetPoints: 7, deuce: false };
    this.state = createMatch(options, "home");

    this.characters = {
      home: createCharacter(APPEARANCES[0]!),
      away: createCharacter(APPEARANCES[2]!),
    };
    this.characters.home.setFacing(0);
    this.characters.away.setFacing(Math.PI);
    this.scene.add(this.characters.home.group, this.characters.away.group);
    this.scene.add(this.shuttleView.group);

    this.landingMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    this.landingMarker.rotation.x = -Math.PI / 2;
    this.landingMarker.visible = false;
    this.scene.add(this.landingMarker);

    this.hud = new Hud(hudParent);

    window.addEventListener(
      "pointerdown",
      () => {
        this.sfx.resume();
      },
      { once: true }
    );
  }

  private setAnim(side: PlayerSide, anim: PlayerAnim): void {
    this.animClock[side] = { anim, t: 0 };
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

  private handleEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === "serve") {
        this.setAnim(ev.side, "serve");
        this.sfx.hit();
      } else if (ev.type === "hit") {
        const anim = ev.shotType === "smash" || ev.shotType === "jumpSmash" ? "smash" : ev.shotType === "drop" ? "drop" : ev.shotType === "drive" ? "drive" : "forehand";
        this.setAnim(ev.side, anim);
        if (ev.shotType === "smash" || ev.shotType === "jumpSmash") {
          this.sfx.smash();
          this.hitstopTimer = HIT.hitstopDuration;
          this.shakeTimer = 0.15;
        } else {
          this.sfx.hit();
        }
      } else if (ev.type === "rallyEnd") {
        if (ev.reason === "netFault") this.sfx.net();
        else if (ev.reason === "serveFault" || ev.reason === "landedOut") this.sfx.fault();
        else this.sfx.score();
        this.setAnim(other(ev.winner), "panic");
        this.setAnim(ev.winner, "idle");
      } else if (ev.type === "setEnd") {
        this.hud.showBanner(`${ev.winner === "home" ? "나" : "상대"} 세트 승리!`, 2.5);
      } else if (ev.type === "matchEnd") {
        this.hud.showBanner(`${ev.winner === "home" ? "승리! 🎉" : "패배..."}`, 5);
      }
    }
  }

  private updateLandingMarker(): void {
    if (this.state.phase === "inRally") {
      const receiverSide = other(this.state.shuttle.lastHitter);
      this.landingMarker.visible = true;
      this.landingMarker.position.set(this.state.shuttle.target.x, 0.02, this.state.shuttle.target.z);
      const mat = this.landingMarker.material as THREE.MeshBasicMaterial;
      mat.color.set(receiverSide === HUMAN ? 0xffe066 : 0xff6666);
    } else {
      this.landingMarker.visible = false;
    }
  }

  private syncVisuals(dt: number): void {
    for (const side of ["home", "away"] as PlayerSide[]) {
      const p = this.state.players[side];
      const rig = this.characters[side];
      rig.group.position.set(p.pos.x, 0, p.pos.z);
      const clock = this.animClock[side];
      clock.t += dt;
      const isOneShotAction = clock.anim !== "idle" && clock.anim !== "run";
      if (isOneShotAction && clock.t > 0.5) {
        clock.anim = p.anim === "run" ? "run" : "idle";
        clock.t = 0;
      } else if (!isOneShotAction) {
        if (p.anim === "run" && clock.anim !== "run") {
          clock.anim = "run";
          clock.t = 0;
        } else if (p.anim !== "run" && clock.anim === "run") {
          clock.anim = "idle";
          clock.t = 0;
        }
      }
      rig.setAnim(clock.anim, clock.t);
    }

    this.shuttleView.setPosition(this.state.shuttle.pos.x, Math.max(0.05, this.state.shuttle.pos.y), this.state.shuttle.pos.z);
    this.updateLandingMarker();

    this.idleTime += dt;
    let shakeOffset = new THREE.Vector3();
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      const mag = Math.max(0, this.shakeTimer) * 0.4;
      shakeOffset = new THREE.Vector3((this.rng() - 0.5) * mag, (this.rng() - 0.5) * mag, 0);
    }
    this.camera.position.copy(this.baseCameraPos).add(shakeOffset);

    this.hud.update(this.state, dt, "나", "상대");
  }

  update(dt: number): void {
    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      this.syncVisuals(0);
      return;
    }

    this.handleHumanInput();
    this.handleCpuInput();

    const { state, events } = step(this.state, dt);
    this.state = state;
    this.handleEvents(events);
    this.syncVisuals(dt);
  }

  dispose(): void {
    this.input.dispose();
  }
}
