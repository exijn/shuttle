import * as THREE from "three";
import { COURT } from "@shuttle/shared";
import { burstParticles, cameraShake } from "./fx.js";
import { track, sideSign, type CutsceneBuilder, type CutsceneContext } from "./types.js";

export const greatWallCutscene: CutsceneBuilder = {
  durationSeconds: 4.5,
  build(ctx: CutsceneContext, tl) {
    const sign = sideSign(ctx.actingSide);
    const width = COURT.singlesSideline * 2 + 0.6;
    const wallHeight = 3.2;

    tl.call(
      () => {
        ctx.camera.position.set(sign * -5.5, 2.6, 0);
        ctx.camera.lookAt(0, 1.6, 0);
      },
      [],
      0
    );

    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x8c8378, roughness: 0.95 });
    const wall = track(ctx, new THREE.Mesh(new THREE.BoxGeometry(0.5, wallHeight, width), stoneMat));
    wall.position.set(0, -wallHeight / 2, 0);
    wall.rotation.y = Math.PI / 2;

    const crenelGroup = track(ctx, new THREE.Group());
    const crenelCount = 10;
    for (let i = 0; i < crenelCount; i++) {
      const c = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.3, 0.3), stoneMat);
      c.position.set(0, wallHeight / 2 + 0.15, -width / 2 + (i + 0.5) * (width / crenelCount));
      crenelGroup.add(c);
    }
    wall.add(crenelGroup);

    tl.call(() => burstParticles(ctx, new THREE.Vector3(0, 0.2, 0), 0xcfc6b8, 70, 2.4, 1.2, "smoke"), [], 0.1);
    tl.to(wall.position, { y: 0, duration: 1.1, ease: "back.out(1.4)" }, 0.1);
    tl.call(() => cameraShake(ctx.camera, 0.25, 0.4), [], 1.0);

    // 성문: 소유자 쪽에서 칠 때만 열리는 틈을 보여준다 (연출용 — 실제 판정은 서버 로직)
    const gate = track(ctx, new THREE.Mesh(new THREE.PlaneGeometry(0.4, wallHeight * 0.8), new THREE.MeshBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0 })));
    gate.rotation.y = Math.PI / 2;
    gate.position.set(0.3 * sign, 0, 0);
    tl.to(gate.material as THREE.MeshBasicMaterial, { opacity: 0.9, duration: 0.3 }, 1.4);
    tl.to(gate.scale, { x: 1.6, duration: 0.6 }, 1.4);
    tl.to(gate.material as THREE.MeshBasicMaterial, { opacity: 0, duration: 0.4 }, 2.4);

    const proxy = { angle: 0 };
    tl.to(proxy, {
      angle: Math.PI * 0.18,
      duration: 2.2,
      ease: "sine.inOut",
      onUpdate: () => {
        ctx.camera.position.x = Math.cos(proxy.angle) * sign * -5.5;
        ctx.camera.position.z = Math.sin(proxy.angle) * 5.5;
        ctx.camera.lookAt(0, 1.6, 0);
      },
    }, 1.6);
  },
};
