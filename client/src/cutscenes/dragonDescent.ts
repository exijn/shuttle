import * as THREE from "three";
import { burstParticles, cameraShake, lightPillar, shockwaveRing } from "./fx.js";
import { track, sideSign, type CutsceneBuilder, type CutsceneContext } from "./types.js";

/**
 * 절차적 동양풍 긴 용 — 무료 모델을 찾지 못해 코드로 고품질을 추구한다.
 * 몸통은 겹치는 구체 체인(기존)보다 촘촘하고 양감 있게, 머리는 뿔/턱/눈을 추가해
 * 실루엣만으로도 "용"이라고 읽히도록 만든다.
 */
function buildDragonMesh(): { group: THREE.Group; followers: THREE.Object3D[] } {
  const group = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffc83d, emissive: 0xff8c00, emissiveIntensity: 1.1, metalness: 0.5, roughness: 0.25 });
  const hornMat = new THREE.MeshStandardMaterial({ color: 0xfff3d6, emissive: 0xffd77a, emissiveIntensity: 0.6, metalness: 0.3, roughness: 0.4 });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff2200 });

  const head = new THREE.Group();
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.3, 0.6, 10), bodyMat);
  snout.rotation.x = Math.PI / 2;
  head.add(snout);
  const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.35, 8), bodyMat);
  jaw.rotation.x = Math.PI / 2;
  jaw.position.set(0, -0.14, 0.15);
  head.add(jaw);
  for (const side of [-1, 1]) {
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.3, 6), hornMat);
    horn.position.set(side * 0.14, 0.22, -0.15);
    horn.rotation.x = -0.5;
    horn.rotation.z = side * 0.25;
    head.add(horn);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 8), eyeMat);
    eye.position.set(side * 0.16, 0.05, -0.1);
    head.add(eye);
  }
  group.add(head);

  // 몸통 — 세그먼트를 더 촘촘하고 많이 둬서 매끈한 뱀 형태로 보이게 한다. 커브를 따라가는
  // "followers" 배열(머리 포함)은 매 프레임 곡선 위 위치로 옮겨지고, 등지느러미는 각자의
  // 몸통 세그먼트에 자식으로 붙어 있어 따로 계산할 필요가 없다.
  const followers: THREE.Object3D[] = [head];
  const segCount = 22;
  for (let i = 0; i < segCount; i++) {
    const t = i / segCount;
    const scale = 1 - t * 0.75;
    const seg = new THREE.Mesh(new THREE.SphereGeometry(0.26 * scale, 10, 8), bodyMat);
    seg.scale.z = 1.6; // z축으로 늘여서 체절 사이 틈을 줄인다
    if (i % 4 === 0 && i < segCount - 2) {
      const fin = new THREE.Mesh(new THREE.ConeGeometry(0.06 * scale + 0.02, 0.22 * scale + 0.05, 4), hornMat);
      fin.position.y = 0.2 * scale;
      fin.rotation.x = Math.PI;
      seg.add(fin);
    }
    group.add(seg);
    followers.push(seg);
  }

  return { group, followers };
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
    tl.call(() => burstParticles(ctx, attackerPos, 0xffdd88, 50, 1.6, 0.8, "spark"), [], 0.15);

    // 2) 용 등장 — 스플라인을 따라 하늘에서 상대 코트로 급강하
    const { group: dragon, followers } = buildDragonMesh();
    track(ctx, dragon);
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
          for (let i = 0; i < followers.length; i++) {
            const segT = Math.max(0, dragonProxy.t - i * 0.014);
            followers[i]!.position.copy(curve.getPoint(Math.min(1, segT)));
          }
        },
      },
      0.9
    );

    // 3) 충돌 — 라켓 관통, 충격파, 카메라 흔들림
    tl.call(
      () => {
        shockwaveRing(ctx, opponentPos, 0xffcf5c, 3.2, 0.5);
        burstParticles(ctx, opponentPos, 0xfff0c0, 110, 2.6, 1.1, "star");
        cameraShake(ctx.camera, 0.35, 0.45);
      },
      [],
      2.85
    );

    // 4) 여운
    tl.to(ctx.camera.position, { x: sign * -3.0, y: 2.1, duration: 1.0, ease: "power1.out" }, 3.0);
  },
};
