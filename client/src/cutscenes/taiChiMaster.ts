import * as THREE from "three";
import { burstParticles, cameraShake } from "./fx.js";
import { track, sideSign, type CutsceneBuilder, type CutsceneContext } from "./types.js";

function buildTaijiTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const g = canvas.getContext("2d")!;
  const r = size / 2;
  g.fillStyle = "#101014";
  g.beginPath();
  g.arc(r, r, r, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#f4f4f4";
  g.beginPath();
  g.arc(r, r, r, -Math.PI / 2, Math.PI / 2);
  g.arc(r, r / 2, r / 2, Math.PI / 2, -Math.PI / 2, true);
  g.arc(r, (3 * r) / 2, r / 2, Math.PI / 2, -Math.PI / 2);
  g.fill();
  g.fillStyle = "#101014";
  g.beginPath();
  g.arc(r, r / 2, r / 10, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#f4f4f4";
  g.beginPath();
  g.arc(r, (3 * r) / 2, r / 10, 0, Math.PI * 2);
  g.fill();
  return new THREE.CanvasTexture(canvas);
}

export const taiChiMasterCutscene: CutsceneBuilder = {
  durationSeconds: 4.5,
  build(ctx: CutsceneContext, tl) {
    const sign = sideSign(ctx.actingSide);
    const defenderPos = ctx.actingGroup.position.clone().setY(1);

    tl.call(
      () => {
        ctx.camera.position.set(defenderPos.x - sign * 1.2, 2.3, defenderPos.z + sign * 4.2);
        ctx.camera.lookAt(defenderPos.x, 1.2, defenderPos.z);
      },
      [],
      0
    );

    // 1) 잔상 — 반투명 복제본이 흩어진다
    const ghostMat = new THREE.MeshBasicMaterial({ color: 0x7fb7ff, transparent: true, opacity: 0.5, depthWrite: false });
    for (let i = 0; i < 3; i++) {
      const ghost = track(ctx, new THREE.Mesh(new THREE.CapsuleGeometry(0.28, 0.8, 4, 8), ghostMat.clone()));
      ghost.position.copy(defenderPos);
      ghost.position.y = 0.85;
      tl.to(
        ghost.position,
        { x: defenderPos.x + (Math.random() - 0.5) * 1.6, z: defenderPos.z + (Math.random() - 0.5) * 1.6, duration: 1.0, ease: "power1.out" },
        0.1 + i * 0.05
      );
      tl.to((ghost.material as THREE.MeshBasicMaterial), { opacity: 0, duration: 0.9 }, 0.3 + i * 0.05);
    }
    tl.call(() => burstParticles(ctx, defenderPos, 0xaad4ff, 60, 1.6, 0.9, "magic"), [], 0.15);

    // 2) 태극 원 등장
    const disc = track(ctx, new THREE.Mesh(new THREE.CircleGeometry(0.85, 48), new THREE.MeshBasicMaterial({ map: buildTaijiTexture(), transparent: true, opacity: 0 })));
    disc.position.set(defenderPos.x, 1.3, defenderPos.z - sign * 0.9);
    disc.lookAt(ctx.camera.position);
    tl.to(disc.material as THREE.MeshBasicMaterial, { opacity: 0.95, duration: 0.4 }, 1.2);
    tl.to(disc.rotation, { z: Math.PI * 2, duration: 2.2, ease: "none" }, 1.2);

    // 3) 손바닥으로 셔틀을 둥글게 감아 돌려보낸다
    const shuttle = track(ctx, new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 8), new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x88aaff, emissiveIntensity: 0.6 })));
    const attackerPos = ctx.opponentGroup.position.clone().setY(1.1);
    shuttle.position.copy(disc.position);
    const swirl = { a: 0 };
    tl.to(
      swirl,
      {
        a: Math.PI * 2.4,
        duration: 1.1,
        ease: "power1.in",
        onUpdate: () => {
          shuttle.position.set(disc.position.x + Math.cos(swirl.a) * 0.6, disc.position.y + Math.sin(swirl.a) * 0.6, disc.position.z);
        },
      },
      1.6
    );
    tl.to(shuttle.position, { x: attackerPos.x, y: attackerPos.y, z: attackerPos.z, duration: 0.7, ease: "power3.in" }, 2.7);
    tl.call(() => cameraShake(ctx.camera, 0.2, 0.3), [], 3.35);
    tl.to(disc.material as THREE.MeshBasicMaterial, { opacity: 0, duration: 0.4 }, 3.4);

    tl.to(ctx.camera.position, { x: defenderPos.x - sign * 0.3, y: 2.0, z: defenderPos.z + sign * 3.2, duration: 0.8 }, 3.6);
  },
};
