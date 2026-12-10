import * as THREE from "three";
import { burstParticles, cameraShake, lightPillar, shockwaveRing } from "./fx.js";
import { track, sideSign, type CutsceneBuilder, type CutsceneContext } from "./types.js";

function buildDragonMesh(): THREE.Group {
  const group = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0xff8c00, emissiveIntensity: 1.1, metalness: 0.4, roughness: 0.3 });

  const head = new THREE.Mesh(new THREE.ConeGeometry(0.32, 0.55, 8), mat);
  head.rotation.x = Math.PI / 2;
  group.add(head);

  const segCount = 13;
  for (let i = 0; i < segCount; i++) {
    const scale = 1 - (i / segCount) * 0.7;
    const seg = new THREE.Mesh(new THREE.SphereGeometry(0.22 * scale, 8, 8), mat);
    group.add(seg);
  }
  return group;
}

export const dragonDescentCutscene: CutsceneBuilder = {
  durationSeconds: 4.5,
  build(ctx: CutsceneContext, tl) {
    const sign = sideSign(ctx.actingSide);
    const attackerPos = ctx.actingGroup.position.clone().setY(1);
    const opponentPos = ctx.opponentGroup.position.clone().setY(1);

    tl.call(
      () => {
        ctx.camera.position.set(sign * -4.5, 2.6, 0.5);
        ctx.camera.lookAt(0, 1.3, opponentPos.z * 0.3);
      },
      [],
      0
    );

    // 1) 변신 — 황금 빛기둥
    const pillar = lightPillar(ctx, attackerPos, 0xffd77a, 5);
    const pillarMat = pillar.material as THREE.MeshBasicMaterial;
    tl.to(pillarMat, { opacity: 0.85, duration: 0.3 }, 0);
    tl.to(pillar.scale, { x: 1.4, z: 1.4, duration: 0.8, ease: "power1.out" }, 0);
    tl.to(pillarMat, { opacity: 0, duration: 0.4 }, 0.7);
    tl.call(() => burstParticles(ctx, attackerPos, 0xffdd88, 50, 1.6, 0.8), [], 0.15);

    // 2) 용 등장 — 스플라인을 따라 하늘에서 상대 코트로 급강하
    const dragon = track(ctx, buildDragonMesh());
    dragon.visible = false;
    const sky = new THREE.Vector3(attackerPos.x, 6, attackerPos.z);
    const approachZ = opponentPos.z + (attackerPos.z > opponentPos.z ? 1 : -1) * 0.6;
    const curve = new THREE.CatmullRomCurve3([
      sky,
      new THREE.Vector3((attackerPos.x + opponentPos.x) / 2, 5, (attackerPos.z + opponentPos.z) / 2),
      new THREE.Vector3(opponentPos.x, 2.4, approachZ),
      new THREE.Vector3(opponentPos.x, 1.1, opponentPos.z),
    ]);

    const dragonProxy = { t: 0 };
    tl.call(() => (dragon.visible = true), [], 0.9);
    tl.to(
      dragonProxy,
      {
        t: 1,
        duration: 1.95,
        ease: "power2.in",
        onUpdate: () => {
          const segs = dragon.children;
          for (let i = 0; i < segs.length; i++) {
            const segT = Math.max(0, dragonProxy.t - i * 0.022);
            segs[i]!.position.copy(curve.getPoint(Math.min(1, segT)));
          }
        },
      },
      0.9
    );

    // 3) 충돌 — 라켓 관통, 충격파, 카메라 흔들림
    tl.call(
      () => {
        shockwaveRing(ctx, opponentPos, 0xffcf5c, 3.2, 0.5);
        burstParticles(ctx, opponentPos, 0xfff0c0, 110, 2.6, 1.1);
        cameraShake(ctx.camera, 0.35, 0.45);
      },
      [],
      2.85
    );

    // 4) 여운
    tl.to(ctx.camera.position, { x: sign * -3.0, y: 2.1, duration: 1.0, ease: "power1.out" }, 3.0);
  },
};
