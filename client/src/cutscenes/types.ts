import * as THREE from "three";
import type { PlayerSide } from "@shuttle/shared";
import type gsap from "gsap";

export interface CutsceneContext {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  actingSide: PlayerSide;
  opponentSide: PlayerSide;
  actingGroup: THREE.Group;
  opponentGroup: THREE.Group;
  seed: number;
  temp: THREE.Object3D[];
}

export interface CutsceneBuilder {
  durationSeconds: number;
  build(ctx: CutsceneContext, tl: gsap.core.Timeline): void;
}

export function track<T extends THREE.Object3D>(ctx: CutsceneContext, obj: T): T {
  ctx.scene.add(obj);
  ctx.temp.push(obj);
  return obj;
}

/** 공격 쪽을 바라보는 좌우 부호. home은 -z쪽, away는 +z쪽에 선다. */
export function sideSign(side: PlayerSide): 1 | -1 {
  return side === "home" ? -1 : 1;
}
