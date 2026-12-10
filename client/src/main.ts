import * as THREE from "three";
import "./fonts.css";
import { buildCourt, buildLighting } from "./court.js";
import { blockIfMobile } from "./device.js";
import { Game } from "./game.js";
import { NetGame } from "./netgame.js";
import { Lobby, type LobbyResult } from "./lobby.js";
import { isDebugMode } from "./debugPanel.js";
import { createRgbeLoader } from "./assets/loaders.js";
import { preloadCharacterTemplates, CHARACTER_ASSET_BYTES } from "./assets/characterCache.js";
import type { PlayerSide, SkillId } from "@shuttle/shared";

interface QaFpsTracker {
  samples: number[];
  avg: number;
  min: number;
  reset(): void;
}

interface QaBridge {
  getPhase(): string;
  getEvents(): string[];
  getScore(): { home: number; away: number };
  forceSkill(side: PlayerSide, skillId: SkillId): void;
  setLoadout(side: PlayerSide, picks: [SkillId, SkillId]): void;
  forceDefense(side: PlayerSide, skillId: SkillId | null): void;
  setQuality(level: "low" | "medium" | "high"): void;
  fps: QaFpsTracker;
}

async function showVersion(): Promise<void> {
  const el = document.getElementById("version-badge");
  if (!el) return;
  try {
    const res = await fetch("/healthz");
    const data = (await res.json()) as { ok: boolean; sha: string };
    el.textContent = `v${data.sha}`;
  } catch {
    el.textContent = "v?";
  }
}

/** 폰트/3D 에셋(캐릭터 GLB, HDRI)이 실제로 다 받아질 때까지 보여주는 로딩 화면. 진행률은 받은 바이트 기준. */
function showLoadingScreen(app: HTMLElement): { setProgress: (ratio: number) => void; hide: () => void } {
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:absolute;inset:0;display:flex;flex-direction:column;gap:14px;align-items:center;justify-content:center;" +
    "background:#06100a;color:#cfe9d8;font-family:system-ui,sans-serif;font-size:16px;z-index:100;";
  const label = document.createElement("div");
  label.textContent = "불러오는 중... 0%";
  const barOuter = document.createElement("div");
  barOuter.style.cssText = "width:240px;height:8px;border-radius:4px;background:#1c3326;overflow:hidden;";
  const barInner = document.createElement("div");
  barInner.style.cssText = "width:0%;height:100%;background:#4fd1b3;transition:width .15s ease-out;";
  barOuter.appendChild(barInner);
  overlay.append(label, barOuter);
  app.appendChild(overlay);
  return {
    setProgress(ratio: number) {
      const pct = Math.round(Math.max(0, Math.min(1, ratio)) * 100);
      label.textContent = `불러오는 중... ${pct}%`;
      barInner.style.width = `${pct}%`;
    },
    hide: () => overlay.remove(),
  };
}

/** HDRI를 환경광(IBL)으로 씌운다. 배경 자체는 코트의 안개/아레나를 그대로 쓰고, 조명만 하늘에서 가져온다. */
async function loadEnvironment(renderer: THREE.WebGLRenderer, scene: THREE.Scene, onProgress: (e: ProgressEvent) => void): Promise<void> {
  const pmrem = new THREE.PMREMGenerator(renderer);
  pmrem.compileEquirectangularShader();
  const hdr = await new Promise<THREE.DataTexture>((resolve, reject) => {
    createRgbeLoader().load("/assets/hdri/sky-day.hdr", resolve, onProgress, (err) => reject(err instanceof Error ? err : new Error(String(err))));
  });
  const envMap = pmrem.fromEquirectangular(hdr).texture;
  scene.environment = envMap;
  hdr.dispose();
  pmrem.dispose();
}

function main(): void {
  void showVersion();
  if (blockIfMobile()) return;

  const app = document.getElementById("app")!;
  const loadingScreen = showLoadingScreen(app);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1a12);
  scene.fog = new THREE.Fog(0x0b1a12, 20, 40);

  const camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 100);
  camera.position.set(0, 3.4, -9.5);
  camera.lookAt(0, 1.2, 2);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  renderer.shadowMap.enabled = true;
  // 아트 디렉션(§5): 스타일라이즈드 PBR + ACES 톤매핑, sRGB 출력.
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  app.appendChild(renderer.domElement);

  scene.add(buildCourt());
  scene.add(buildLighting());

  window.addEventListener("resize", () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });

  let active: Game | NetGame | null = null;

  const fps: QaFpsTracker = {
    samples: [],
    avg: 0,
    min: 0,
    reset() {
      this.samples = [];
      this.avg = 0;
      this.min = 0;
    },
  };

  if (isDebugMode()) {
    const bridge: QaBridge = {
      getPhase: () => active?.getDebugSnapshot().phase ?? "none",
      getEvents: () => active?.getDebugSnapshot().events ?? [],
      getScore: () => active?.getDebugSnapshot().score ?? { home: 0, away: 0 },
      forceSkill: (side, skillId) => {
        if (active instanceof Game) active.forceSkill(side, skillId);
      },
      setLoadout: (side, picks) => {
        if (active instanceof Game) active.debugSetLoadout(side, picks);
      },
      forceDefense: (side, skillId) => {
        if (active instanceof Game) active.debugSetSkillPress(side, skillId);
      },
      setQuality: (level) => {
        active?.setQuality(level);
      },
      fps,
    };
    (window as unknown as { __qa: QaBridge }).__qa = bridge;
  }

  function startLoop(): void {
    let lastTime = performance.now();
    function tick(): void {
      const now = performance.now();
      // 0.05s 상한은 (물리 안정성을 위해) 유지하되, 너무 낮으면 컷씬의 GSAP 타임라인(실시간 기준)과
      // 시뮬레이션의 dt 누적 시계가 프레임이 드문 상황에서 서로 어긋나 화면이 중간에 평상시 뷰로
      // 되돌아가 버리는 문제가 있었다. 상한을 조금 올려 그 괴리를 줄인다.
      const dt = Math.min(0.1, (now - lastTime) / 1000);
      lastTime = now;

      if (dt > 0) {
        const instantFps = 1 / dt;
        fps.samples.push(instantFps);
        if (fps.samples.length > 300) fps.samples.shift();
        fps.avg = fps.samples.reduce((a, b) => a + b, 0) / fps.samples.length;
        fps.min = Math.min(...fps.samples);
      }

      active?.update(dt);
      if (active?.isCutscenePlaying()) {
        active.renderCutscene();
      } else {
        renderer.render(scene, camera);
      }
      requestAnimationFrame(tick);
    }
    tick();
  }

  function onLobbyReady(result: LobbyResult): void {
    lobby.hide();
    if (result.mode === "cpu") {
      active = new Game(scene, camera, renderer, app, result.options);
    } else {
      active = new NetGame(scene, camera, renderer, app, result.socket, result.joined);
    }
  }

  const lobby = new Lobby(app, onLobbyReady);
  startLoop();

  const HDRI_BYTES = 1_090_000; // sky-day.hdr 실측 용량(약 1.04MB) 근사치 — 진행률 계산용
  const totalBytes = Object.values(CHARACTER_ASSET_BYTES).reduce((a, b) => a + b, 0) + HDRI_BYTES;
  const loadedBytes = new Map<string, number>();
  function reportProgress(key: string, loaded: number): void {
    loadedBytes.set(key, loaded);
    const sum = Array.from(loadedBytes.values()).reduce((a, b) => a + b, 0);
    loadingScreen.setProgress(sum / totalBytes);
  }

  void Promise.all([
    preloadCharacterTemplates(renderer, (key, event) => reportProgress(key, event.lengthComputable ? event.loaded : 0)),
    loadEnvironment(renderer, scene, (event) => reportProgress("hdri", event.lengthComputable ? event.loaded : 0)),
    document.fonts.ready,
  ])
    .then(() => {
      // 셰이더 프리컴파일(워밍업) — 코트/조명 등 지금까지 올라온 지오메트리 기준.
      // 캐릭터/컷씬 전용 머티리얼은 각 매치/스킬 시작 시점에 비로소 씬에 추가되므로 거기서 추가 워밍업이 더 필요하다.
      renderer.compile(scene, camera);
      loadingScreen.setProgress(1);
      requestAnimationFrame(() => requestAnimationFrame(loadingScreen.hide));
    })
    .catch((err) => {
      console.error("에셋 로딩 실패:", err);
      loadingScreen.hide();
    });
}

main();
