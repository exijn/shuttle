import * as THREE from "three";
import type { AppearancePreset, PlayerAnim } from "@shuttle/shared";

export interface CharacterRig {
  group: THREE.Group;
  setAnim(anim: PlayerAnim, elapsedInAnim: number): void;
  setFacing(angleRad: number): void;
}

function limbMesh(w: number, h: number, d: number, color: number): THREE.Mesh {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color }));
  mesh.castShadow = true;
  return mesh;
}

/** 팔다리가 있는 로우폴리 인형형 캐릭터. 본 애니메이션 없이 절차적 포즈로 움직인다. */
export function createCharacter(appearance: AppearancePreset): CharacterRig {
  const group = new THREE.Group();

  const skin = new THREE.Color(appearance.skinColor);
  const outfit = new THREE.Color(appearance.outfitColor);
  const hair = new THREE.Color(appearance.hairColor);
  const hat = new THREE.Color(appearance.hatColor);

  const hip = new THREE.Group();
  hip.position.y = 0.9;
  group.add(hip);

  const torso = limbMesh(0.42, 0.6, 0.26, outfit.getHex());
  torso.position.y = 0.32;
  hip.add(torso);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.19, 10, 10), new THREE.MeshStandardMaterial({ color: skin.getHex() }));
  head.position.y = 0.76;
  head.castShadow = true;
  hip.add(head);

  const hairMesh = new THREE.Mesh(new THREE.SphereGeometry(0.2, 8, 8, 0, Math.PI * 2, 0, Math.PI / 1.8), new THREE.MeshStandardMaterial({ color: hair.getHex() }));
  hairMesh.position.y = 0.8;
  hip.add(hairMesh);

  const hatMesh = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.18, 12), new THREE.MeshStandardMaterial({ color: hat.getHex() }));
  hatMesh.position.y = 0.98;
  hip.add(hatMesh);

  function makeArm(side: 1 | -1): { pivot: THREE.Group; hand: THREE.Object3D } {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.26, 0.58, 0);
    const upper = limbMesh(0.11, 0.3, 0.11, skin.getHex());
    upper.position.y = -0.15;
    pivot.add(upper);
    const lower = limbMesh(0.09, 0.26, 0.09, skin.getHex());
    lower.position.y = -0.42;
    pivot.add(lower);
    const hand = new THREE.Group();
    hand.position.y = -0.55;
    pivot.add(hand);
    return { pivot, hand };
  }

  function makeLeg(side: 1 | -1): THREE.Group {
    const pivot = new THREE.Group();
    pivot.position.set(side * 0.12, 0, 0);
    const thigh = limbMesh(0.13, 0.32, 0.13, outfit.clone().multiplyScalar(0.8).getHex());
    thigh.position.y = -0.16;
    pivot.add(thigh);
    const shin = limbMesh(0.11, 0.3, 0.11, skin.clone().multiplyScalar(0.9).getHex());
    shin.position.y = -0.46;
    pivot.add(shin);
    return pivot;
  }

  const armL = makeArm(-1);
  const armR = makeArm(1);
  hip.add(armL.pivot, armR.pivot);

  const legL = makeLeg(-1);
  const legR = makeLeg(1);
  group.add(legL, legR);

  const racket = new THREE.Group();
  const handle = limbMesh(0.03, 0.22, 0.03, 0x3a2a1a);
  handle.position.y = -0.11;
  racket.add(handle);
  const headRing = new THREE.Mesh(new THREE.TorusGeometry(0.14, 0.02, 6, 16), new THREE.MeshStandardMaterial({ color: 0xdedede }));
  headRing.position.y = 0.14;
  racket.add(headRing);
  racket.rotation.z = Math.PI / 2.4;
  armR.hand.add(racket);

  function pose(anim: PlayerAnim, t: number): void {
    // 기본 포즈로 리셋
    armL.pivot.rotation.set(0, 0, 0);
    armR.pivot.rotation.set(0, 0, 0);
    legL.rotation.set(0, 0, 0);
    legR.rotation.set(0, 0, 0);
    hip.position.y = 0.9;
    hip.rotation.set(0, 0, 0);
    group.position.y = 0;

    switch (anim) {
      case "idle": {
        const breathe = Math.sin(t * 2) * 0.03;
        hip.position.y = 0.9 + breathe;
        armL.pivot.rotation.x = 0.15;
        armR.pivot.rotation.x = 0.15;
        break;
      }
      case "run": {
        const freq = 10;
        legL.rotation.x = Math.sin(t * freq) * 0.7;
        legR.rotation.x = Math.sin(t * freq + Math.PI) * 0.7;
        armL.pivot.rotation.x = Math.sin(t * freq + Math.PI) * 0.6;
        armR.pivot.rotation.x = Math.sin(t * freq) * 0.6;
        hip.position.y = 0.9 + Math.abs(Math.sin(t * freq)) * 0.04;
        break;
      }
      case "forehand": {
        const swing = Math.min(1, t / 0.25);
        armR.pivot.rotation.x = -1.6 + swing * 2.2;
        armR.pivot.rotation.z = -0.4 + swing * 0.6;
        armL.pivot.rotation.x = 0.4;
        break;
      }
      case "backhand": {
        const swing = Math.min(1, t / 0.25);
        armR.pivot.rotation.x = 0.6 - swing * 1.4;
        armR.pivot.rotation.z = 0.5 - swing * 0.8;
        armL.pivot.rotation.x = -0.3;
        break;
      }
      case "smash": {
        const swing = Math.min(1, t / 0.2);
        armR.pivot.rotation.x = -2.4 + swing * 3.0;
        armL.pivot.rotation.x = -1.2 + swing * 0.6;
        break;
      }
      case "jumpSmash": {
        const swing = Math.min(1, t / 0.25);
        const jumpArc = Math.sin(Math.min(1, t / 0.5) * Math.PI);
        group.position.y = jumpArc * 0.55;
        armR.pivot.rotation.x = -2.6 + swing * 3.1;
        armL.pivot.rotation.x = -1.3;
        legL.rotation.x = 0.6;
        legR.rotation.x = -0.4;
        break;
      }
      case "drop": {
        const swing = Math.min(1, t / 0.2);
        armR.pivot.rotation.x = -0.7 + swing * 0.9;
        break;
      }
      case "drive": {
        const swing = Math.min(1, t / 0.15);
        armR.pivot.rotation.x = -0.3 + swing * 0.5;
        armR.pivot.rotation.z = -0.9 + swing * 1.1;
        break;
      }
      case "serve": {
        const swing = Math.min(1, t / 0.3);
        armL.pivot.rotation.x = 0.9 - swing * 0.6;
        armR.pivot.rotation.x = -1.8 + swing * 2.3;
        break;
      }
      case "land": {
        const squat = Math.max(0, 1 - t / 0.2);
        legL.rotation.x = 0.5 * squat;
        legR.rotation.x = 0.5 * squat;
        hip.position.y = 0.9 - 0.08 * squat;
        break;
      }
      case "stun": {
        hip.rotation.z = Math.sin(t * 14) * 0.15;
        armL.pivot.rotation.z = 0.3;
        armR.pivot.rotation.z = -0.3;
        break;
      }
      case "panic": {
        armL.pivot.rotation.z = Math.sin(t * 20) * 0.5 + 0.4;
        armR.pivot.rotation.z = -Math.sin(t * 20 + 1) * 0.5 - 0.4;
        armL.pivot.rotation.x = -0.3;
        armR.pivot.rotation.x = -0.3;
        hip.position.z = -Math.min(0.3, t * 0.4);
        break;
      }
    }
  }

  pose("idle", 0);

  return {
    group,
    setAnim(anim, elapsedInAnim) {
      pose(anim, elapsedInAnim);
    },
    setFacing(angleRad) {
      group.rotation.y = angleRad;
    },
  };
}
