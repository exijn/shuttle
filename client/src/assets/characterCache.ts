import * as THREE from "three";
import type { GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { createGltfLoader } from "./loaders.js";

export interface CharacterTemplate {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const MODEL_PATHS: Record<string, string> = {
  mint: "/assets/models/characters/character-male-a.glb",
  coral: "/assets/models/characters/character-male-b.glb",
  sky: "/assets/models/characters/character-female-a.glb",
  sun: "/assets/models/characters/character-female-b.glb",
};

/** 다운로드 진행률 계산용 — 실제 파일 용량(byte, 압축본 기준)과 대략 맞춰 둔다. */
export const CHARACTER_ASSET_BYTES: Record<string, number> = {
  mint: 79_156,
  coral: 78_256,
  sky: 81_940,
  sun: 79_904,
};

const cache = new Map<string, CharacterTemplate>();

export function getCharacterTemplate(appearanceId: string): CharacterTemplate {
  const tpl = cache.get(appearanceId) ?? cache.get("mint");
  if (!tpl) throw new Error(`캐릭터 템플릿이 아직 로드되지 않음: ${appearanceId}`);
  return tpl;
}

/** 앱 시작 시 로딩 화면 동안 4종 캐릭터 GLB를 전부 미리 받아 캐시에 채운다. */
export async function preloadCharacterTemplates(
  renderer: THREE.WebGLRenderer,
  onProgress?: (key: string, event: ProgressEvent) => void
): Promise<void> {
  const loader = createGltfLoader(renderer);
  await Promise.all(
    Object.entries(MODEL_PATHS).map(
      ([id, path]) =>
        new Promise<void>((resolve, reject) => {
          loader.load(
            path,
            (gltf: GLTF) => {
              cache.set(id, { scene: gltf.scene, animations: gltf.animations });
              resolve();
            },
            (event) => onProgress?.(id, event),
            (err) => reject(err instanceof Error ? err : new Error(String(err)))
          );
        })
    )
  );
}
