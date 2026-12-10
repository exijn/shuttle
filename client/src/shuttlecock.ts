import * as THREE from "three";

const TRAIL_LENGTH = 14;

/** 멀리서도 눈에 띄도록 셔틀콕 뒤에 깔아주는 은은한 가산 블렌딩 헤일로. */
function buildHalo(): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,240,0.9)");
  grad.addColorStop(1, "rgba(255,255,240,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(0.42, 0.42, 1);
  return sprite;
}

export class ShuttlecockView {
  readonly group: THREE.Group;
  private trailPositions: THREE.Vector3[] = [];
  private trailLine: THREE.Line;
  private shuttle: THREE.Group;

  constructor() {
    this.group = new THREE.Group();
    this.group.add(buildHalo());

    this.shuttle = new THREE.Group();
    const cork = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    const skirt = new THREE.Mesh(
      new THREE.ConeGeometry(0.09, 0.2, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide })
    );
    skirt.position.y = -0.13;
    skirt.rotation.x = Math.PI;
    this.shuttle.add(cork, skirt);
    this.group.add(this.shuttle);

    const geo = new THREE.BufferGeometry().setFromPoints(new Array(TRAIL_LENGTH).fill(new THREE.Vector3()));
    const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7 });
    this.trailLine = new THREE.Line(geo, mat);
    this.group.add(this.trailLine);
  }

  setPosition(x: number, y: number, z: number): void {
    const prev = this.trailPositions[0];
    this.group.position.set(x, y, z);

    // 셔틀의 코르크(머리)가 진행 방향을 향하도록 — 멀리서도 날아가는 방향이 읽히게 한다.
    if (prev) {
      const vx = x - prev.x;
      const vy = y - prev.y;
      const vz = z - prev.z;
      const dist = Math.hypot(vx, vy, vz);
      if (dist > 0.001) {
        const dir = new THREE.Vector3(vx, vy, vz).normalize();
        const quat = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
        this.shuttle.quaternion.slerp(quat, 0.6);
      }
    }

    this.trailPositions.unshift(new THREE.Vector3(x, y, z));
    if (this.trailPositions.length > TRAIL_LENGTH) this.trailPositions.pop();
    const points = this.trailPositions.concat(new Array(TRAIL_LENGTH - this.trailPositions.length).fill(new THREE.Vector3(x, y, z)));
    const positions = this.trailLine.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < TRAIL_LENGTH; i++) {
      const p = points[i]!;
      positions.setXYZ(i, p.x - x, p.y - y, p.z - z);
    }
    positions.needsUpdate = true;
  }

  resetTrail(): void {
    this.trailPositions = [];
  }
}
