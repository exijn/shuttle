import * as THREE from "three";

const TRAIL_LENGTH = 14;

export class ShuttlecockView {
  readonly group: THREE.Group;
  private trailPositions: THREE.Vector3[] = [];
  private trailLine: THREE.Line;

  constructor() {
    this.group = new THREE.Group();
    const cork = new THREE.Mesh(new THREE.SphereGeometry(0.035, 8, 8), new THREE.MeshStandardMaterial({ color: 0xffffff }));
    const skirt = new THREE.Mesh(
      new THREE.ConeGeometry(0.06, 0.14, 8, 1, true),
      new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide })
    );
    skirt.position.y = -0.09;
    skirt.rotation.x = Math.PI;
    this.group.add(cork, skirt);

    const geo = new THREE.BufferGeometry().setFromPoints(new Array(TRAIL_LENGTH).fill(new THREE.Vector3()));
    const mat = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5 });
    this.trailLine = new THREE.Line(geo, mat);
    this.group.add(this.trailLine);
  }

  setPosition(x: number, y: number, z: number): void {
    this.group.position.set(x, y, z);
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
