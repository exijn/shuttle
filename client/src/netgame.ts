import * as THREE from "three";
import type { Socket } from "socket.io-client";
import {
  ClientEvents,
  NETWORK,
  ServerEvents,
  type MatchState,
  type PickSkillsPayload,
  type PlayerSide,
  type ReservePayload,
  type RoomJoinedPayload,
  type ShotReservation,
  type SkillId,
  type SkillPressPayload,
  type SnapshotPayload,
  type Vec3,
} from "@shuttle/shared";
import { MatchRenderer } from "./renderer.js";
import { InputController, type ShotKey } from "./input.js";
import { findAppearance } from "./appearances.js";
import { SkillPickUi } from "./skillPickUi.js";

function other(side: PlayerSide): PlayerSide {
  return side === "home" ? "away" : "home";
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return { x: lerp(a.x, b.x, t), y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) };
}

interface BufferedSnapshot {
  recvTime: number;
  state: MatchState;
}

/** 서버가 권위를 갖는 온라인 1:1 대전. 클라이언트는 입력 의도만 보내고 스냅샷을 보간해서 그린다. */
export class NetGame {
  private renderer: MatchRenderer;
  private input = new InputController();
  private buffer: BufferedSnapshot[] = [];
  private latestState: MatchState | null = null;
  private lastSent: ShotReservation | null | undefined = undefined;
  private mySide: PlayerSide;
  private rematchUi: HTMLButtonElement | null = null;
  private skillPickUi: SkillPickUi;
  private wasPicking = false;
  private eventLog: string[] = [];

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    glRenderer: THREE.WebGLRenderer,
    private hudParent: HTMLElement,
    private socket: Socket,
    joined: RoomJoinedPayload
  ) {
    this.mySide = joined.side;
    const homeAppearance = findAppearance(joined.side === "home" ? joined.appearanceId : joined.opponentAppearanceId);
    const awayAppearance = findAppearance(joined.side === "away" ? joined.appearanceId : joined.opponentAppearanceId);
    this.renderer = new MatchRenderer(scene, camera, glRenderer, hudParent, homeAppearance, awayAppearance, joined.side);
    this.skillPickUi = new SkillPickUi(hudParent, (picks) => {
      const payload: PickSkillsPayload = { skillIds: picks };
      this.socket.emit(ClientEvents.PickSkills, payload);
    });

    socket.on(ServerEvents.Snapshot, (payload: SnapshotPayload) => {
      this.latestState = payload.state;
      this.buffer.push({ recvTime: performance.now(), state: payload.state });
      while (this.buffer.length > 12) this.buffer.shift();
      this.renderer.applyEvents(payload.events);
      for (const e of payload.events) {
        this.eventLog.push(e.type);
        if (this.eventLog.length > 200) this.eventLog.shift();
      }
      if (payload.events.some((e) => e.type === "matchEnd")) this.showRematchButton();
    });

    socket.on(ServerEvents.OpponentLeft, () => {
      this.showMessage("상대가 나갔어요. 30초 안에 돌아오지 않으면 방이 닫혀요.");
    });
  }

  private showMessage(text: string): void {
    const el = document.createElement("div");
    el.textContent = text;
    el.style.cssText =
      "position:absolute;top:50px;left:50%;transform:translateX(-50%);background:rgba(0,0,0,0.6);color:#fff;padding:8px 14px;border-radius:8px;z-index:20;font-family:system-ui,sans-serif;";
    this.hudParent.appendChild(el);
    setTimeout(() => el.remove(), 4000);
  }

  private showRematchButton(): void {
    if (this.rematchUi) return;
    const btn = document.createElement("button");
    btn.textContent = "한 판 더";
    btn.style.cssText =
      "position:absolute;left:50%;bottom:60px;transform:translateX(-50%);padding:12px 20px;font-size:16px;border-radius:10px;border:none;background:#4fd1b3;color:#06160a;font-weight:700;cursor:pointer;z-index:20;";
    btn.addEventListener("click", () => {
      this.socket.emit(ClientEvents.Rematch);
      btn.remove();
      this.rematchUi = null;
    });
    this.hudParent.appendChild(btn);
    this.rematchUi = btn;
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

  private sendSkillPress(skillId: SkillId | null): void {
    const payload: SkillPressPayload = { skillId };
    this.socket.emit(ClientEvents.SkillPress, payload);
  }

  private handlePickPhase(): void {
    const state = this.latestState;
    if (!state) return;
    const picking = state.phase === "skillPick";
    if (picking && !this.wasPicking) this.skillPickUi.reset();
    if (!picking) {
      this.skillPickUi.hide();
      this.wasPicking = picking;
      return;
    }
    this.skillPickUi.update(state.pickTimer);
    this.wasPicking = picking;
  }

  private handleInput(): void {
    const state = this.latestState;
    if (!state) return;

    if (state.phase === "skillCutscene") {
      const cut = state.activeCutscene;
      const skillKeys = this.input.consumeSkillPresses();
      if (cut && cut.stage === "attack" && cut.attackerSide !== this.mySide) {
        for (const k of skillKeys) {
          const picked = state.skills[this.mySide].picked;
          const skillId = k === "q" ? picked?.[0] : picked?.[1];
          if (skillId) this.sendSkillPress(skillId);
        }
      }
    }

    const isMyTurnToServe = state.phase === "preServe" && state.scoring.server === this.mySide;
    const isMyTurnToReceive = state.phase === "inRally" && other(state.shuttle.lastHitter) === this.mySide;
    if (!isMyTurnToServe && !isMyTurnToReceive) return;

    const axes = this.input.getAxes();
    const jump = this.input.isJumpHeld();
    const presses = this.input.consumePresses();
    const skillKeys = this.input.consumeSkillPresses();
    let next: ShotReservation | null = state.players[this.mySide].reservation;

    for (const key of presses) {
      const shotType = this.requestedKeyToShot(key, isMyTurnToServe);
      if (!shotType) continue;
      next = { shotType, lateral: axes.lateral, depth: axes.depth, jump };
    }
    if (next) {
      next = { ...next, lateral: axes.lateral, depth: axes.depth, jump };
    }

    if (JSON.stringify(next) !== JSON.stringify(this.lastSent)) {
      this.lastSent = next;
      const payload: ReservePayload = { reservation: next };
      this.socket.emit(ClientEvents.Reserve, payload);
    }

    for (const k of skillKeys) {
      const picked = state.skills[this.mySide].picked;
      const skillId = k === "q" ? picked?.[0] : picked?.[1];
      if (skillId) this.sendSkillPress(skillId);
    }
  }

  private getRenderState(): MatchState | null {
    if (this.buffer.length === 0) return null;
    const targetTime = performance.now() - NETWORK.interpolationBufferMs;
    if (targetTime <= this.buffer[0]!.recvTime) return this.buffer[0]!.state;
    const last = this.buffer[this.buffer.length - 1]!;
    if (targetTime >= last.recvTime) return last.state;

    for (let i = 0; i < this.buffer.length - 1; i++) {
      const a = this.buffer[i]!;
      const b = this.buffer[i + 1]!;
      if (targetTime >= a.recvTime && targetTime <= b.recvTime) {
        const span = b.recvTime - a.recvTime;
        const t = span > 0 ? (targetTime - a.recvTime) / span : 1;
        return {
          ...b.state,
          players: {
            home: { ...b.state.players.home, pos: { x: lerp(a.state.players.home.pos.x, b.state.players.home.pos.x, t), z: lerp(a.state.players.home.pos.z, b.state.players.home.pos.z, t) } },
            away: { ...b.state.players.away, pos: { x: lerp(a.state.players.away.pos.x, b.state.players.away.pos.x, t), z: lerp(a.state.players.away.pos.z, b.state.players.away.pos.z, t) } },
          },
          shuttle: { ...b.state.shuttle, pos: lerpVec3(a.state.shuttle.pos, b.state.shuttle.pos, t) },
        };
      }
    }
    return last.state;
  }

  isCutscenePlaying(): boolean {
    return this.renderer.isCutscenePlaying();
  }

  renderCutscene(): void {
    this.renderer.renderCutsceneFrame();
  }

  setQuality(level: "low" | "medium" | "high"): void {
    this.renderer.setQuality(level);
  }

  /** QA 하니스 전용: 현재 단계/최근 이벤트/점수를 읽는다. */
  getDebugSnapshot(): { phase: string; events: string[]; score: { home: number; away: number } } {
    const state = this.latestState;
    return {
      phase: state?.phase ?? "unknown",
      events: this.eventLog.slice(-50),
      score: { home: state?.scoring.current.home ?? 0, away: state?.scoring.current.away ?? 0 },
    };
  }

  update(dt: number): void {
    this.handlePickPhase();
    this.handleInput();
    const renderState = this.getRenderState();
    if (renderState) this.renderer.sync(renderState, dt);
  }

  dispose(): void {
    this.input.dispose();
    this.socket.disconnect();
    this.rematchUi?.remove();
    this.skillPickUi.remove();
  }
}
