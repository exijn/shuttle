import * as THREE from "three";
import { HIT, mulberry32, type AppearancePreset, type MatchState, type PlayerAnim, type PlayerSide, type SimEvent } from "@shuttle/shared";
import { createCharacter, type CharacterRig } from "./character.js";
import { ShuttlecockView } from "./shuttlecock.js";
import { SfxEngine } from "./audio.js";
import { Hud } from "./hud.js";
import { CutsceneDirector } from "./cutscenes/director.js";

function other(side: PlayerSide): PlayerSide {
  return side === "home" ? "away" : "home";
}

/**
 * MatchState를 3D 장면 + HUD로 그려내는 부분만 담당한다. 시뮬레이션을 직접 돌리지 않으므로
 * 로컬 CPU 모드(game.ts)와 온라인 모드(netgame.ts) 둘 다에서 재사용한다.
 */
export class MatchRenderer {
  private characters: Record<PlayerSide, CharacterRig>;
  private shuttleView = new ShuttlecockView();
  private landingMarker: THREE.Mesh;
  private sfx = new SfxEngine();
  private hud: Hud;
  private rng = mulberry32(Date.now() & 0xffffffff);
  private camera: THREE.PerspectiveCamera;
  private localSide: PlayerSide;

  private animClock: Record<PlayerSide, { anim: PlayerAnim; t: number }> = {
    home: { anim: "idle", t: 0 },
    away: { anim: "idle", t: 0 },
  };
  private shakeTimer = 0;
  private baseCameraPos: THREE.Vector3;
  private cutscene: CutsceneDirector;
  private hitboxRing: THREE.Mesh;
  private debugHitboxes = false;

  constructor(
    scene: THREE.Scene,
    camera: THREE.PerspectiveCamera,
    glRenderer: THREE.WebGLRenderer,
    hudParent: HTMLElement,
    homeAppearance: AppearancePreset,
    awayAppearance: AppearancePreset,
    localSide: PlayerSide
  ) {
    this.camera = camera;
    this.localSide = localSide;

    if (localSide === "home") {
      camera.position.set(0, 3.4, -9.5);
      camera.lookAt(0, 1.2, 2);
    } else {
      camera.position.set(0, 3.4, 9.5);
      camera.lookAt(0, 1.2, -2);
    }
    this.baseCameraPos = camera.position.clone();

    this.characters = {
      home: createCharacter(homeAppearance),
      away: createCharacter(awayAppearance),
    };
    this.characters.home.setFacing(0);
    this.characters.away.setFacing(Math.PI);
    scene.add(this.characters.home.group, this.characters.away.group, this.shuttleView.group);

    this.landingMarker = new THREE.Mesh(
      new THREE.RingGeometry(0.35, 0.5, 24),
      new THREE.MeshBasicMaterial({ color: 0xffe066, transparent: true, opacity: 0.8, side: THREE.DoubleSide })
    );
    this.landingMarker.rotation.x = -Math.PI / 2;
    this.landingMarker.visible = false;
    scene.add(this.landingMarker);

    this.hitboxRing = new THREE.Mesh(
      new THREE.RingGeometry(HIT.contactRadius - 0.03, HIT.contactRadius, 32),
      new THREE.MeshBasicMaterial({ color: 0x00ffea, transparent: true, opacity: 0.6, side: THREE.DoubleSide })
    );
    this.hitboxRing.rotation.x = -Math.PI / 2;
    this.hitboxRing.visible = false;
    scene.add(this.hitboxRing);

    this.hud = new Hud(hudParent);
    this.cutscene = new CutsceneDirector(scene, glRenderer, hudParent, {
      home: this.characters.home.group,
      away: this.characters.away.group,
    });

    window.addEventListener("pointerdown", () => this.sfx.resume(), { once: true });
  }

  isCutscenePlaying(): boolean {
    return this.cutscene.isActive();
  }

  setDebugHitboxes(enabled: boolean): void {
    this.debugHitboxes = enabled;
  }

  renderCutsceneFrame(): void {
    this.cutscene.renderFrame();
  }

  private setAnim(side: PlayerSide, anim: PlayerAnim): void {
    this.animClock[side] = { anim, t: 0 };
  }

  applyEvents(events: SimEvent[]): void {
    for (const ev of events) {
      if (ev.type === "serve") {
        this.setAnim(ev.side, "serve");
        this.sfx.hit();
      } else if (ev.type === "hit") {
        const anim =
          ev.shotType === "smash" || ev.shotType === "jumpSmash"
            ? "smash"
            : ev.shotType === "drop"
              ? "drop"
              : ev.shotType === "drive"
                ? "drive"
                : "forehand";
        this.setAnim(ev.side, anim);
        if (ev.shotType === "smash" || ev.shotType === "jumpSmash") {
          this.sfx.smash();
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
        const winnerLabel = (ev.winner === this.localSide ? "나" : "상대") + " 세트 승리!";
        this.hud.showBanner(winnerLabel, 2.5);
      } else if (ev.type === "matchEnd") {
        this.hud.showBanner(ev.winner === this.localSide ? "승리! 🎉" : "패배...", 5);
      } else if (ev.type === "skillCast") {
        this.cutscene.start(ev.skillId, ev.side, ev.seed, ev.isChain);
      }
    }
  }

  sync(state: MatchState, dt: number): void {
    for (const side of ["home", "away"] as PlayerSide[]) {
      const p = state.players[side];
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

    this.shuttleView.setPosition(state.shuttle.pos.x, Math.max(0.05, state.shuttle.pos.y), state.shuttle.pos.z);

    if (state.phase === "inRally") {
      const receiverSide = other(state.shuttle.lastHitter);
      this.landingMarker.visible = true;
      this.landingMarker.position.set(state.shuttle.target.x, 0.02, state.shuttle.target.z);
      const mat = this.landingMarker.material as THREE.MeshBasicMaterial;
      mat.color.set(receiverSide === this.localSide ? 0xffe066 : 0xff6666);
    } else {
      this.landingMarker.visible = false;
    }

    if (this.debugHitboxes && state.phase === "inRally") {
      this.hitboxRing.visible = true;
      this.hitboxRing.position.set(state.shuttle.pos.x, 0.03, state.shuttle.pos.z);
    } else {
      this.hitboxRing.visible = false;
    }

    let shakeOffset = new THREE.Vector3();
    if (this.shakeTimer > 0) {
      this.shakeTimer -= dt;
      const mag = Math.max(0, this.shakeTimer) * 0.4;
      shakeOffset = new THREE.Vector3((this.rng() - 0.5) * mag, (this.rng() - 0.5) * mag, 0);
    }
    this.camera.position.copy(this.baseCameraPos).add(shakeOffset);

    const homeLabel = this.localSide === "home" ? "나" : "상대";
    const awayLabel = this.localSide === "away" ? "나" : "상대";
    this.hud.update(state, dt, homeLabel, awayLabel, this.localSide);
  }

  get hitstopDuration(): number {
    return HIT.hitstopDuration;
  }
}
