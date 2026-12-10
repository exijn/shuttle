import * as THREE from "three";
import { clone as cloneSkeleton } from "three/examples/jsm/utils/SkeletonUtils.js";
import type { PlayerAnim } from "@shuttle/shared";
import { getCharacterTemplate } from "./assets/characterCache.js";

export interface CharacterRig {
  group: THREE.Group;
  /** speedRatio: 0~1+, 실제 이동 속도 / 최대 속도. run 재생 속도를 실제 이동 속도에 맞춰 발이 미끄러지지 않게 한다. */
  setAnim(anim: PlayerAnim, elapsedInAnim: number, speedRatio?: number): void;
  setFacing(angleRad: number): void;
}

/** Kenney Mini Characters 원본은 약 0.67m — 코트/네트/카메라 스케일(실제 성인 기준)에 맞춰 키운다. */
const MODEL_SCALE = 2.55;

/**
 * Kenney Mini Characters 리그는 스킨 웨이트가 torso/root 쪽에 치우쳐 있어, 팔 본을 직접 절차적으로
 * 회전시키는 방식은 화면상 변화가 거의 없었다(실측: armR.rotation을 크게 바꿔도 포즈가 거의 안 바뀜 —
 * scale 변경은 분명히 보임, 즉 본 자체는 살아있지만 회전 영향이 약함). 반면 실제 클립은 같은 본을
 * 움직여도 뚜렷하게 보인다. 그래서 배드민턴 전용 스윙 클립이 없는 동작도 전부 가장 가까운 실제
 * 클립으로 매핑해 재생한다(절차적 본 회전은 쓰지 않는다 — 이 선택은 docs/ART_DIRECTION.md 참고).
 */
const CLIP_FOR_ANIM: Record<PlayerAnim, string> = {
  idle: "idle",
  run: "sprint",
  forehand: "attack-melee-right",
  backhand: "attack-melee-right",
  smash: "attack-melee-right",
  jumpSmash: "jump",
  drop: "attack-melee-right",
  drive: "attack-melee-right",
  serve: "attack-melee-right",
  land: "crouch",
  stun: "fall",
  panic: "emote-no",
};

/** 한 번 재생하고 끝나는(루프하지 않는) 동작들 — 스윙류, 경직, 당황, 착지. */
const ONE_SHOT: ReadonlySet<PlayerAnim> = new Set(["forehand", "backhand", "smash", "jumpSmash", "drop", "drive", "serve", "land", "stun", "panic"]);

function buildRacket(): THREE.Group {
  const racket = new THREE.Group();
  const gripMat = new THREE.MeshStandardMaterial({ color: 0x3a2a1a, roughness: 0.8 });
  const frameMat = new THREE.MeshStandardMaterial({ color: 0xe8e8e8, roughness: 0.4, metalness: 0.3 });
  const stringMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55 });

  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.017, 0.14, 8), gripMat);
  grip.position.y = -0.07;
  racket.add(grip);

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.011, 0.16, 8), frameMat);
  shaft.position.y = 0.08;
  racket.add(shaft);

  const headRing = new THREE.Mesh(new THREE.TorusGeometry(0.1, 0.012, 8, 20), frameMat);
  headRing.position.y = 0.26;
  racket.add(headRing);

  // 스트링(격자) — 가는 평면 두 장을 교차시켜 그물처럼 보이게 한다 (실 하나씩이 아니라 저비용 근사).
  const stringPlaneV = new THREE.Mesh(new THREE.PlaneGeometry(0.0015, 0.17), stringMat);
  const stringCountV = 9;
  const stringGroup = new THREE.Group();
  for (let i = 0; i < stringCountV; i++) {
    const s = stringPlaneV.clone();
    s.position.set(-0.085 + (i / (stringCountV - 1)) * 0.17, 0.26, 0);
    stringGroup.add(s);
  }
  for (let i = 0; i < stringCountV; i++) {
    const s = new THREE.Mesh(new THREE.PlaneGeometry(0.17, 0.0015), stringMat);
    s.position.set(0, 0.26 - 0.085 + (i / (stringCountV - 1)) * 0.17, 0);
    stringGroup.add(s);
  }
  racket.add(stringGroup);

  racket.rotation.z = Math.PI / 2.3;
  return racket;
}

/** 리깅된 GLB(Kenney Mini Characters, CC0)를 복제해 쓴다. 전부 AnimationMixer로 실제 클립을 재생한다. */
export function createCharacter(appearanceId: string): CharacterRig {
  const template = getCharacterTemplate(appearanceId);
  const scene = cloneSkeleton(template.scene) as THREE.Group;
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (mesh.isMesh) {
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      const mat = mesh.material as THREE.MeshStandardMaterial;
      if (mat) {
        mat.roughness = 0.82;
        mat.metalness = 0;
      }
    }
  });

  const group = new THREE.Group();
  const modelRoot = new THREE.Group();
  modelRoot.scale.setScalar(MODEL_SCALE);
  modelRoot.add(scene);
  group.add(modelRoot);

  const armR = scene.getObjectByName("arm-right") as THREE.Object3D;

  // 라켓은 "실제 크기(m)"로 만들어 두고, arm-right 본은 MODEL_SCALE배 확대된 캐릭터 내부에 있으므로
  // 라켓 그룹 자체에 역스케일을 줘서 완성된 화면에서 의도한 실제 크기로 보이게 한다.
  const racket = buildRacket();
  racket.scale.setScalar(1 / MODEL_SCALE);
  racket.position.set(0, -0.22 / MODEL_SCALE, 0.02 / MODEL_SCALE);
  armR.add(racket);

  const mixer = new THREE.AnimationMixer(scene);
  const actions = new Map<PlayerAnim, THREE.AnimationAction>();
  for (const [anim, clipName] of Object.entries(CLIP_FOR_ANIM) as [PlayerAnim, string][]) {
    const clip = template.animations.find((c) => c.name === clipName);
    if (clip) {
      const action = mixer.clipAction(clip);
      if (ONE_SHOT.has(anim)) {
        action.setLoop(THREE.LoopOnce, 1);
        action.clampWhenFinished = true;
      }
      actions.set(anim, action);
    }
  }
  let currentAction: THREE.AnimationAction | null = null;
  let prevClockT = 0;

  function playClip(anim: PlayerAnim): void {
    const next = actions.get(anim) ?? null;
    if (next === currentAction) return;
    if (currentAction) currentAction.fadeOut(0.15);
    if (next) next.reset().fadeIn(0.15).play();
    currentAction = next;
  }

  return {
    group,
    setAnim(anim, elapsedInAnim, speedRatio = 1) {
      // elapsedInAnim(현재 동작 시작 후 경과 시간)만 전달받으므로, 이전 프레임과의 차로 dt를 역산한다.
      // 동작이 막 바뀌어 elapsedInAnim이 작아졌을 땐 그 값 자체를 dt로 쓴다.
      const delta = elapsedInAnim - prevClockT;
      const dt = Math.max(0, Math.min(0.1, delta >= 0 ? delta : elapsedInAnim));
      prevClockT = elapsedInAnim;

      playClip(anim);
      const action = actions.get(anim);
      if (action && anim === "run") {
        action.timeScale = Math.max(0.5, Math.min(1.6, speedRatio));
      } else if (action) {
        action.timeScale = 1;
      }
      mixer.update(dt);
    },
    setFacing(angleRad) {
      group.rotation.y = angleRad;
    },
  };
}
