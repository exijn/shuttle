import * as THREE from "three";
import gsap from "gsap";
import { BloomEffect, ChromaticAberrationEffect, EffectComposer, EffectPass, RenderPass, VignetteEffect } from "postprocessing";
import { SKILL_DEFINITIONS, type PlayerSide, type SkillId } from "@shuttle/shared";
import { CUTSCENE_BUILDERS } from "./registry.js";
import { setFxQuality } from "./fx.js";
import type { CutsceneContext } from "./types.js";

export type QualityLevel = "low" | "medium" | "high";
const QUALITY_PARTICLE_MULTIPLIER: Record<QualityLevel, number> = { low: 0.35, medium: 0.7, high: 1.0 };
const QUALITY_BLOOM_INTENSITY: Record<QualityLevel, number> = { low: 0.7, medium: 1.0, high: 1.3 };

/** 스킬 컷씬 연출 전담: 중계 카메라, 후처리, 레터박스/타이틀 DOM 오버레이, 타임라인 재생. */
export class CutsceneDirector {
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private overlay: HTMLDivElement;
  private letterTop: HTMLDivElement;
  private letterBottom: HTMLDivElement;
  private titleEl: HTMLDivElement;
  private titleSubEl: HTMLDivElement;
  private chainEl: HTMLDivElement;
  private active = false;
  private tempObjects: THREE.Object3D[] = [];
  private bloom: BloomEffect;
  private quality: QualityLevel = "high";

  constructor(
    private scene: THREE.Scene,
    renderer: THREE.WebGLRenderer,
    hudParent: HTMLElement,
    private characterGroups: Record<PlayerSide, THREE.Group>
  ) {
    this.camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 100);
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(scene, this.camera));
    this.bloom = new BloomEffect({ intensity: 1.3, luminanceThreshold: 0.25, luminanceSmoothing: 0.3 });
    this.composer.addPass(
      new EffectPass(
        this.camera,
        this.bloom,
        new ChromaticAberrationEffect({ offset: new THREE.Vector2(0.0012, 0.0012), radialModulation: false, modulationOffset: 0 }),
        new VignetteEffect({ darkness: 0.55, offset: 0.25 })
      )
    );

    this.overlay = document.createElement("div");
    this.overlay.style.cssText = "position:absolute;inset:0;pointer-events:none;z-index:30;opacity:0;transition:opacity .15s;";
    hudParent.appendChild(this.overlay);

    this.letterTop = this.makeBar("top");
    this.letterBottom = this.makeBar("bottom");

    this.titleEl = document.createElement("div");
    this.titleEl.style.cssText =
      "position:absolute;left:50%;top:36%;transform:translate(-50%,-50%);font-family:'Ma Shan Zheng',serif;font-size:min(14vw,110px);color:#ffe9a8;" +
      "text-shadow:0 0 30px rgba(255,210,100,0.9),0 0 60px rgba(255,160,40,0.6);opacity:0;white-space:nowrap;";
    this.titleSubEl = document.createElement("div");
    this.titleSubEl.style.cssText =
      "position:absolute;left:50%;top:54%;transform:translate(-50%,-50%);font-family:'Black Han Sans',sans-serif;font-size:min(4vw,30px);" +
      "letter-spacing:4px;color:#fff;text-shadow:0 2px 8px rgba(0,0,0,0.8);opacity:0;white-space:nowrap;";
    this.chainEl = document.createElement("div");
    this.chainEl.style.cssText =
      "position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);font-family:'Ma Shan Zheng',serif;font-size:min(10vw,72px);" +
      "color:#fff;text-shadow:0 0 24px rgba(255,255,255,0.9);opacity:0;white-space:nowrap;";

    this.overlay.append(this.letterTop, this.letterBottom, this.titleEl, this.titleSubEl, this.chainEl);
  }

  private makeBar(pos: "top" | "bottom"): HTMLDivElement {
    const bar = document.createElement("div");
    bar.style.cssText = `position:absolute;left:0;right:0;${pos}:0;height:0;background:#000;`;
    return bar;
  }

  isActive(): boolean {
    return this.active;
  }

  setQuality(level: QualityLevel): void {
    this.quality = level;
    setFxQuality(QUALITY_PARTICLE_MULTIPLIER[level]);
    this.bloom.intensity = QUALITY_BLOOM_INTENSITY[level];
  }

  getQuality(): QualityLevel {
    return this.quality;
  }

  renderFrame(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer.setSize(w, h);
    this.composer.render();
  }

  private cleanupTemp(): void {
    for (const obj of this.tempObjects) {
      obj.parent?.remove(obj);
      obj.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.geometry) mesh.geometry.dispose();
        const mat = mesh.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
        else mat?.dispose();
      });
    }
    this.tempObjects = [];
  }

  private playChainTransition(onComplete: () => void): void {
    this.chainEl.textContent = "그러나——!";
    gsap
      .timeline()
      .set(this.chainEl, { opacity: 0 })
      .to(this.chainEl, { opacity: 1, duration: 0.3 })
      .to(this.chainEl, { opacity: 1, duration: 0.6 })
      .to(this.chainEl, { opacity: 0, duration: 0.3, onComplete });
  }

  start(skillId: SkillId, actingSide: PlayerSide, seed: number, isChain: boolean): void {
    this.active = true;
    this.overlay.style.opacity = "1";
    if (isChain) {
      this.playChainTransition(() => this.playSkill(skillId, actingSide, seed));
    } else {
      this.playSkill(skillId, actingSide, seed);
    }
  }

  private playSkill(skillId: SkillId, actingSide: PlayerSide, seed: number): void {
    const builder = CUTSCENE_BUILDERS[skillId];
    const def = SKILL_DEFINITIONS[skillId];

    const ctx: CutsceneContext = {
      scene: this.scene,
      camera: this.camera,
      actingSide,
      opponentSide: actingSide === "home" ? "away" : "home",
      actingGroup: this.characterGroups[actingSide],
      opponentGroup: this.characterGroups[actingSide === "home" ? "away" : "home"],
      seed,
      temp: this.tempObjects,
    };

    const tl = gsap.timeline({
      onComplete: () => {
        this.cleanupTemp();
        this.active = false;
        this.overlay.style.opacity = "0";
        gsap.set([this.letterTop, this.letterBottom], { height: 0 });
        gsap.set([this.titleEl, this.titleSubEl], { opacity: 0 });
      },
    });

    tl.to([this.letterTop, this.letterBottom], { height: "9%", duration: 0.25 }, 0);
    tl.call(
      () => {
        this.titleEl.textContent = def.nameHanja;
        this.titleSubEl.textContent = def.nameKo;
      },
      [],
      0.2
    );
    tl.to(this.titleEl, { opacity: 1, duration: 0.4 }, 0.2);
    tl.to(this.titleSubEl, { opacity: 1, duration: 0.4 }, 0.3);
    tl.to(this.titleEl, { opacity: 0, duration: 0.3 }, 1.6);
    tl.to(this.titleSubEl, { opacity: 0, duration: 0.3 }, 1.6);

    builder.build(ctx, tl);

    tl.to([this.letterTop, this.letterBottom], { height: 0, duration: 0.25 }, Math.max(0.3, builder.durationSeconds - 0.25));
  }
}
