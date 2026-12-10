import * as THREE from "three";
import "./fonts.css";
import { buildCourt, buildLighting } from "./court.js";
import { blockIfMobile } from "./device.js";
import { Game } from "./game.js";
import { NetGame } from "./netgame.js";
import { Lobby, type LobbyResult } from "./lobby.js";
import { isDebugMode } from "./debugPanel.js";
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

/** 폰트/첫 프레임 준비가 끝날 때까지 보여주는 최소한의 로딩 화면. 컷씬용 폰트가 늦게 뜨는 걸 막는다. */
function showLoadingScreen(app: HTMLElement): () => void {
  const overlay = document.createElement("div");
  overlay.style.cssText =
    "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;" +
    "background:#06100a;color:#cfe9d8;font-family:system-ui,sans-serif;font-size:18px;z-index:100;";
  overlay.textContent = "불러오는 중...";
  app.appendChild(overlay);
  return () => overlay.remove();
}

function main(): void {
  void showVersion();
  if (blockIfMobile()) return;

  const app = document.getElementById("app")!;
  const hideLoadingScreen = showLoadingScreen(app);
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

  void document.fonts.ready.then(() => {
    requestAnimationFrame(() => requestAnimationFrame(hideLoadingScreen));
  });
}

main();
