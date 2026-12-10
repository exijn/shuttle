import * as THREE from "three";
import { COURT, HIT, MOVEMENT, mulberry32, type AppearancePreset, type MatchState, type PlayerAnim, type PlayerSide, type SimEvent } from "@shuttle/shared";
import { createCharacter, type CharacterRig } from "./character.js";
import { ShuttlecockView } from "./shuttlecock.js";
import { SfxEngine } from "./audio.js";
import { Hud } from "./hud.js";
import { CutsceneDirector, type QualityLevel } from "./cutscenes/director.js";
import { spawnHitSpark } from "./cutscenes/fx.js";

function other(side: PlayerSide): PlayerSide {
  return side === "home" ? "away" : "home";
}

/** 만리장성 지속 시간(최대 10초) 동안 실제 플레이 화면에도 보여야 하는 성벽. 컷씬용과 별개의 간단한 버전. */
function buildPersistentWall(): THREE.Group {
  const group = new THREE.Group();
  const width = COURT.singlesSideline * 2 + 0.6;
  const wallHeight = 2.6;
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8c8378, roughness: 0.95, transparent: true, opacity: 0.92 });
  // 코트 좌표계: x=좌우(사이드라인 방향), z=코트 길이 방향. 벽은 네트처럼 x축으로 넓고 z축으로 얇아야 한다.
  const wall = new THREE.Mesh(new THREE.BoxGeometry(width, wallHeight, 0.4), stoneMat);
  wall.position.y = wallHeight / 2;
  wall.castShadow = true;
  group.add(wall);
  const crenelCount = 10;
  for (let i = 0; i < crenelCount; i++) {
    const c = new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.26, 0.45), stoneMat);
    c.position.set(-width / 2 + (i + 0.5) * (width / crenelCount), wallHeight + 0.13, 0);
    group.add(c);
  }
  return group;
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
  private lastPhase = "preServe";

  private animClock: Record<PlayerSide, { anim: PlayerAnim; t: number }> = {
    home: { anim: "idle", t: 0 },
    away: { anim: "idle", t: 0 },
  };
  private lastPos: Record<PlayerSide, { x: number; z: number }> = {
    home: { x: 0, z: 0 },
    away: { x: 0, z: 0 },
  };
  private shakeTimer = 0;
  private baseCameraPos: THREE.Vector3;
  private cutscene: CutsceneDirector;
  private hitboxRing: THREE.Mesh;
  private debugHitboxes = false;
  private glRenderer: THREE.WebGLRenderer;
  private wallGroup: THREE.Group;
  private freezeRing: THREE.Mesh;
  private scene: THREE.Scene;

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
    this.glRenderer = glRenderer;
    this.scene = scene;

    if (localSide === "home") {
      camera.position.set(0, 3.4, -9.5);
      camera.lookAt(0, 1.2, 2);
    } else {
      camera.position.set(0, 3.4, 9.5);
      camera.lookAt(0, 1.2, -2);
    }
    this.baseCameraPos = camera.position.clone();

    this.characters = {
      home: createCharacter(homeAppearance.id),
      away: createCharacter(awayAppearance.id),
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

    this.wallGroup = buildPersistentWall();
    this.wallGroup.visible = false;
    scene.add(this.wallGroup);

    this.freezeRing = new THREE.Mesh(
      new THREE.CylinderGeometry(0.75, 0.75, 2.2, 20, 1, true),
      new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0.3, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    );
    this.freezeRing.visible = false;
    scene.add(this.freezeRing);

    this.hud = new Hud(hudParent);
    this.cutscene = new CutsceneDirector(scene, glRenderer, hudParent, {
      home: this.characters.home.group,
      away: this.characters.away.group,
    });

    window.addEventListener("pointerdown", () => this.sfx.resume(), { once: true });
  }

  /**
   * GSAP 타임라인(실시간 기준)과 시뮬레이션의 dt 누적 시계는 서로 다른 시간 소스라서, 프레임이
   * 드문드문 찍히는 상황(부하)에서는 둘이 어긋날 수 있다. GSAP가 먼저 끝나도 시뮬레이션이 아직
   * 'skillCutscene' 단계면 평상시 화면으로 튀어 돌아가지 않도록, 둘 중 하나라도 진행 중이면
   * 컷씬 화면을 유지한다.
   */
  isCutscenePlaying(): boolean {
    return this.cutscene.isActive() || this.lastPhase === "skillCutscene";
  }

  setDebugHitboxes(enabled: boolean): void {
    this.debugHitboxes = enabled;
  }

  setQuality(level: QualityLevel): void {
    this.cutscene.setQuality(level);
    const pixelRatioCap = level === "low" ? 1 : level === "medium" ? 1.5 : 2;
    this.glRenderer.setPixelRatio(Math.min(window.devicePixelRatio, pixelRatioCap));
  }

  getQuality(): QualityLevel {
    return this.cutscene.getQuality();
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
        const isStrong = ev.shotType === "smash" || ev.shotType === "jumpSmash";
        spawnHitSpark(this.scene, this.shuttleView.group.position, isStrong);
        if (isStrong) {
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
    this.lastPhase = state.phase;
    for (const side of ["home", "away"] as PlayerSide[]) {
      const p = state.players[side];
      const rig = this.characters[side];
      rig.group.position.set(p.pos.x, 0, p.pos.z);
      const prev = this.lastPos[side];
      const dist = dt > 0 ? Math.hypot(p.pos.x - prev.x, p.pos.z - prev.z) : 0;
      const speedRatio = dt > 0 ? dist / dt / MOVEMENT.maxRunSpeed : 1;
      prev.x = p.pos.x;
      prev.z = p.pos.z;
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
      rig.setAnim(clock.anim, clock.t, speedRatio);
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

    const wallActive = state.greatWall !== null && state.simClock < state.greatWall.expiresAt;
    this.wallGroup.visible = wallActive;
    if (wallActive) {
      // 성벽 주인이 away면 벽이 away 쪽(네트 너머)을 바라보지만 위치 자체는 항상 네트 라인
      this.wallGroup.position.set(0, 0, 0);
    }

    const freezeActive = state.timeStop !== null && state.simClock < state.timeStop.expiresAt;
    this.freezeRing.visible = freezeActive;
    if (freezeActive && state.timeStop) {
      const frozenPos = state.players[state.timeStop.side].pos;
      this.freezeRing.position.set(frozenPos.x, 1.1, frozenPos.z);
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
