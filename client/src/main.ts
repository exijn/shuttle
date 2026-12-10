import * as THREE from "three";
import { buildCourt, buildLighting } from "./court.js";
import { blockIfMobile } from "./device.js";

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

  function tick(): void {
    renderer.render(scene, camera);
    requestAnimationFrame(tick);
  }
  tick();
}

main();
