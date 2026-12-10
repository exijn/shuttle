import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { DRACOLoader } from "three/examples/jsm/loaders/DRACOLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";
import { RGBELoader } from "three/examples/jsm/loaders/RGBELoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

/**
 * 압축 포맷(meshopt/draco/ktx2) 전부를 지원하는 공용 GLTFLoader.
 * 현재 캐릭터 에셋은 meshopt만 쓰지만, 추후 에셋이 draco/ktx2를 쓸 수도 있어 전부 배선해 둔다.
 */
export function createGltfLoader(renderer: THREE.WebGLRenderer): GLTFLoader {
  const draco = new DRACOLoader();
  draco.setDecoderPath("/decoders/draco/");

  const ktx2 = new KTX2Loader();
  ktx2.setTranscoderPath("/decoders/basis/");
  ktx2.detectSupport(renderer);

  const loader = new GLTFLoader();
  loader.setDRACOLoader(draco);
  loader.setKTX2Loader(ktx2);
  loader.setMeshoptDecoder(MeshoptDecoder);
  return loader;
}

export function createRgbeLoader(): RGBELoader {
  return new RGBELoader();
}

/** 알려진 에셋 바이트 크기 합 대비 실제 수신 바이트로 진행률(%)을 계산한다. */
export class ByteProgressTracker {
  private loaded = new Map<string, number>();
  private readonly totalBytes: number;
  private onUpdate: (ratio: number) => void;

  constructor(assetSizesBytes: Record<string, number>, onUpdate: (ratio: number) => void) {
    this.totalBytes = Object.values(assetSizesBytes).reduce((a, b) => a + b, 0);
    this.onUpdate = onUpdate;
  }

  /** 개별 로더의 onProgress(ProgressEvent)에 연결해서 쓴다. */
  track(key: string): (event: ProgressEvent) => void {
    return (event: ProgressEvent) => {
      const loadedBytes = event.lengthComputable ? event.loaded : 0;
      this.loaded.set(key, loadedBytes);
      this.report();
    };
  }

  markDone(key: string, bytes: number): void {
    this.loaded.set(key, bytes);
    this.report();
  }

  private report(): void {
    if (this.totalBytes <= 0) return;
    const sum = Array.from(this.loaded.values()).reduce((a, b) => a + b, 0);
    this.onUpdate(Math.min(1, sum / this.totalBytes));
  }
}
