import * as THREE from "three";
import { burstParticles, shockwaveRing } from "./fx.js";
import { track, sideSign, type CutsceneBuilder, type CutsceneContext } from "./types.js";

function buildClock(): THREE.Group {
  const group = new THREE.Group();
  const face = new THREE.Mesh(
    new THREE.CircleGeometry(0.9, 32),
    new THREE.MeshStandardMaterial({ color: 0xe8e8f5, emissive: 0x3344aa, emissiveIntensity: 0.3, side: THREE.DoubleSide })
  );
  group.add(face);
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.06, 8, 32), new THREE.MeshStandardMaterial({ color: 0x2a2a3a, metalness: 0.6 }));
  group.add(rim);
  const hourHand = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.5, 0.02), new THREE.MeshStandardMaterial({ color: 0x111122 }));
  hourHand.position.y = 0.2;
  hourHand.rotation.z = 0.6;
  group.add(hourHand);
  const minuteHand = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.75, 0.02), new THREE.MeshStandardMaterial({ color: 0x111122 }));
  minuteHand.position.y = 0.3;
  minuteHand.rotation.z = -1.1;
  group.add(minuteHand);
  return group;
}

export const timeStopCutscene: CutsceneBuilder = {
  durationSeconds: 4.5,
  build(ctx: CutsceneContext, tl) {
    const sign = sideSign(ctx.opponentSide);
    const opponentPos = ctx.opponentGroup.position.clone().setY(1);

    tl.call(
      () => {
        ctx.camera.position.set(opponentPos.x + sign * 1.5, 3.0, opponentPos.z - sign * 4.5);
        ctx.camera.lookAt(opponentPos.x, 1.3, opponentPos.z);
      },
      [],
      0
    );

    const clock = track(ctx, buildClock());
    clock.position.set(opponentPos.x, 3.4, opponentPos.z);
    clock.scale.setScalar(0);
    tl.to(clock.scale, { x: 1, y: 1, z: 1, duration: 0.5, ease: "back.out(2)" }, 0.1);
    tl.to(clock.rotation, { z: Math.PI * 4, duration: 1.3, ease: "power1.in" }, 0.6);

    tl.call(
      () => {
        clock.visible = false;
        burstParticles(ctx, clock.position, 0xbfe3ff, 90, 2.0, 1.0, "star");
        shockwaveRing(ctx, opponentPos, 0x7fd0ff, 2.6, 0.7);
      },
      [],
      1.9
    );

    // 상대 주변에 얼음빛 기둥이 서서히 차오른다 (정지 상태 표현)
    const freezeRing = track(
      ctx,
      new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.75, 2.2, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x9fd8ff, transparent: true, opacity: 0, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, depthWrite: false }))
    );
    freezeRing.position.copy(opponentPos);
    tl.to((freezeRing.material as THREE.MeshBasicMaterial), { opacity: 0.35, duration: 0.5 }, 2.0);

    tl.to(
      ctx.camera.position,
      {
        x: opponentPos.x,
        y: 2.4,
        z: opponentPos.z - sign * 6,
        duration: 1.6,
        ease: "power1.out",
      },
      2.6
    );
    tl.to((freezeRing.material as THREE.MeshBasicMaterial), { opacity: 0, duration: 0.4 }, 4.0);
  },
};
