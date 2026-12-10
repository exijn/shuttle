import * as THREE from "three";
import "./fonts.css";
import { buildCourt, buildLighting } from "./court.js";
import { blockIfMobile } from "./device.js";
import { Game } from "./game.js";
import { NetGame } from "./netgame.js";
import { Lobby, type LobbyResult } from "./lobby.js";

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

function main(): void {
  void showVersion();
  if (blockIfMobile()) return;

  const app = document.getElementById("app")!;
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

  function startLoop(): void {
    let lastTime = performance.now();
    function tick(): void {
      const now = performance.now();
      const dt = Math.min(0.05, (now - lastTime) / 1000);
      lastTime = now;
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
      active = new Game(scene, camera, renderer, app);
    } else {
      active = new NetGame(scene, camera, renderer, app, result.socket, result.joined);
    }
  }

  const lobby = new Lobby(app, onLobbyReady);
  startLoop();
}

main();
