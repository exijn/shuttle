import * as THREE from "three";
import gsap from "gsap";
import { track, type CutsceneContext } from "./types.js";

let qualityMultiplier = 1;

/** 그래픽 품질 설정에 따라 파티클 개수를 줄인다 (low=0.4, medium=0.7, high=1.0). */
export function setFxQuality(multiplier: number): void {
  qualityMultiplier = multiplier;
}

/** Kenney Particle Pack(CC0) 스프라이트 — 사각 포인트 대신 실제 텍스처로 파티클을 그린다. */
export type ParticleSprite = "light" | "spark" | "star" | "smoke" | "magic" | "flare";
const SPRITE_FILES: Record<ParticleSprite, string> = {
  light: "/assets/vfx/light_01.png",
  spark: "/assets/vfx/spark_02.png",
  star: "/assets/vfx/star_02.png",
  smoke: "/assets/vfx/smoke_04.png",
  magic: "/assets/vfx/magic_01.png",
  flare: "/assets/vfx/flare_01.png",
};
const textureLoader = new THREE.TextureLoader();
const textureCache = new Map<ParticleSprite, THREE.Texture>();
function getSpriteTexture(sprite: ParticleSprite): THREE.Texture {
  let tex = textureCache.get(sprite);
  if (!tex) {
    tex = textureLoader.load(SPRITE_FILES[sprite]);
    tex.colorSpace = THREE.SRGBColorSpace;
    textureCache.set(sprite, tex);
  }
  return tex;
}

/** 황금 파티클 버스트 (Points, 텍스처 스프라이트). count개를 중심에서 바깥으로 퍼뜨리고 서서히 사라지게 한다. */
export function burstParticles(
  ctx: CutsceneContext,
  at: THREE.Vector3,
  color: number,
  countBase = 80,
  spread = 2.2,
  duration = 1.0,
  sprite: ParticleSprite = "light"
): void {
  const count = Math.max(8, Math.round(countBase * qualityMultiplier));
  const positions = new Float32Array(count * 3);
  const velocities: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = at.x;
    positions[i * 3 + 1] = at.y;
    positions[i * 3 + 2] = at.z;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.random() * Math.PI;
    const r = spread * (0.3 + Math.random() * 0.7);
    velocities.push(new THREE.Vector3(Math.sin(phi) * Math.cos(theta) * r, Math.cos(phi) * r * 0.6 + 1, Math.sin(phi) * Math.sin(theta) * r));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color,
    map: getSpriteTexture(sprite),
    size: 0.16,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  track(ctx, new THREE.Points(geo, mat));

  const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;
  const proxy = { t: 0 };
  gsap.to(proxy, {
    t: 1,
    duration,
    ease: "power1.out",
    onUpdate: () => {
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < count; i++) {
        arr[i * 3] = at.x + velocities[i]!.x * proxy.t;
        arr[i * 3 + 1] = at.y + velocities[i]!.y * proxy.t - 2 * proxy.t * proxy.t;
        arr[i * 3 + 2] = at.z + velocities[i]!.z * proxy.t;
      }
      posAttr.needsUpdate = true;
      mat.opacity = 1 - proxy.t;
    },
  });
}

/** 바닥에서 퍼지는 충격파 링. */
export function shockwaveRing(ctx: CutsceneContext, at: THREE.Vector3, color: number, maxRadius = 3, duration = 0.6): void {
  const ring = track(
    ctx,
    new THREE.Mesh(new THREE.RingGeometry(0.1, 0.25, 32), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.9, side: THREE.DoubleSide }))
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.copy(at);
  gsap.to(ring.scale, { x: maxRadius, y: maxRadius, z: maxRadius, duration, ease: "power2.out" });
  gsap.to(ring.material as THREE.MeshBasicMaterial, { opacity: 0, duration, ease: "power2.out" });
}

/** 수직 빛기둥. */
export function lightPillar(ctx: CutsceneContext, at: THREE.Vector3, color: number, height = 6): THREE.Mesh {
  const mesh = track(
    ctx,
    new THREE.Mesh(
      new THREE.CylinderGeometry(0.5, 0.9, height, 16, 1, true),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false })
    )
  );
  mesh.position.copy(at);
  mesh.position.y = height / 2;
  return mesh;
}

/**
 * 컷씬이 아닌 평상시 랠리 화면에서 쓰는 가벼운 히트 스파크. CutsceneContext 없이 scene에 직접 붙이고,
 * 애니메이션이 끝나면 스스로 지운다 (스매시처럼 강한 샷은 더 크고 진하게).
 */
export function spawnHitSpark(scene: THREE.Scene, at: THREE.Vector3, strong = false): void {
  const count = strong ? 18 : 9;
  const spread = strong ? 1.4 : 0.8;
  const positions = new Float32Array(count * 3);
  const velocities: THREE.Vector3[] = [];
  for (let i = 0; i < count; i++) {
    positions[i * 3] = at.x;
    positions[i * 3 + 1] = at.y;
    positions[i * 3 + 2] = at.z;
    const theta = Math.random() * Math.PI * 2;
    const r = spread * (0.4 + Math.random() * 0.6);
    velocities.push(new THREE.Vector3(Math.cos(theta) * r, Math.random() * r * 0.8, Math.sin(theta) * r));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: strong ? 0xffcf5c : 0xffffff,
    map: getSpriteTexture("spark"),
    size: strong ? 0.14 : 0.09,
    transparent: true,
    opacity: 1,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });
  const points = new THREE.Points(geo, mat);
  scene.add(points);
  const posAttr = geo.getAttribute("position") as THREE.BufferAttribute;
  const proxy = { t: 0 };
  gsap.to(proxy, {
    t: 1,
    duration: strong ? 0.35 : 0.22,
    ease: "power2.out",
    onUpdate: () => {
      const arr = posAttr.array as Float32Array;
      for (let i = 0; i < count; i++) {
        arr[i * 3] = at.x + velocities[i]!.x * proxy.t;
        arr[i * 3 + 1] = at.y + velocities[i]!.y * proxy.t;
        arr[i * 3 + 2] = at.z + velocities[i]!.z * proxy.t;
      }
      posAttr.needsUpdate = true;
      mat.opacity = 1 - proxy.t;
    },
    onComplete: () => {
      scene.remove(points);
      geo.dispose();
      mat.dispose();
    },
  });
}

export function cameraShake(camera: THREE.Camera, magnitude = 0.2, duration = 0.3): void {
  const base = camera.position.clone();
  const proxy = { t: 0 };
  gsap.to(proxy, {
    t: 1,
    duration,
    ease: "power1.out",
    onUpdate: () => {
      const m = magnitude * (1 - proxy.t);
      camera.position.set(base.x + (Math.random() - 0.5) * m, base.y + (Math.random() - 0.5) * m, base.z + (Math.random() - 0.5) * m);
    },
    onComplete: () => camera.position.copy(base),
  });
}
