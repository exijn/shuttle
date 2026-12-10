import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { COURT } from "@shuttle/shared";

const GROUND_WIDTH = COURT.singlesSideline * 2 + 2;
const GROUND_LENGTH = COURT.halfLength * 2 + 2;

/**
 * 바닥 색상 + 흰 라인을 하나의 캔버스 텍스처로 구워낸다. 1px GL 라인 대신 실제 "텍스처가 있는
 * 코트 바닥" 느낌을 내고, 라인도 또렷한 폭을 가진 데칼처럼 보이게 한다.
 */
function buildCourtFloorTexture(): THREE.CanvasTexture {
  const pxPerMeter = 140;
  const w = Math.round(GROUND_WIDTH * pxPerMeter);
  const h = Math.round(GROUND_LENGTH * pxPerMeter);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const toPx = (xMeters: number, zMeters: number): [number, number] => [w / 2 + xMeters * pxPerMeter, h / 2 + zMeters * pxPerMeter];

  // 아웃코트(바깥 테두리) 바탕
  ctx.fillStyle = "#3e8f66";
  ctx.fillRect(0, 0, w, h);

  // 인코트(실제 단식 코트 영역) — 살짝 밝은 톤 + 미세한 질감으로 단색 느낌을 줄인다.
  const [inX0, inZ0] = toPx(-COURT.singlesSideline, -COURT.halfLength);
  const [inX1, inZ1] = toPx(COURT.singlesSideline, COURT.halfLength);
  ctx.fillStyle = "#4caf7d";
  ctx.fillRect(inX0, inZ0, inX1 - inX0, inZ1 - inZ0);

  // 미세 노이즈로 완전 단색 평면이 되는 걸 피한다 (저비용 절차적 그레인).
  const grain = ctx.createImageData(w, h);
  for (let i = 0; i < grain.data.length; i += 4) {
    const n = (Math.random() - 0.5) * 10;
    grain.data[i] = grain.data[i + 1] = grain.data[i + 2] = 128 + n;
    grain.data[i + 3] = 10;
  }
  const grainCanvas = document.createElement("canvas");
  grainCanvas.width = w;
  grainCanvas.height = h;
  grainCanvas.getContext("2d")!.putImageData(grain, 0, 0);
  ctx.globalCompositeOperation = "overlay";
  ctx.drawImage(grainCanvas, 0, 0);
  ctx.globalCompositeOperation = "source-over";

  // 라인
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = Math.max(2, pxPerMeter * 0.04);
  ctx.lineCap = "square";
  const line = (ax: number, az: number, bx: number, bz: number) => {
    const [x0, z0] = toPx(ax, az);
    const [x1, z1] = toPx(bx, bz);
    ctx.beginPath();
    ctx.moveTo(x0, z0);
    ctx.lineTo(x1, z1);
    ctx.stroke();
  };
  line(-COURT.singlesSideline, -COURT.halfLength, -COURT.singlesSideline, COURT.halfLength);
  line(COURT.singlesSideline, -COURT.halfLength, COURT.singlesSideline, COURT.halfLength);
  line(-COURT.singlesSideline, -COURT.halfLength, COURT.singlesSideline, -COURT.halfLength);
  line(-COURT.singlesSideline, COURT.halfLength, COURT.singlesSideline, COURT.halfLength);
  line(-COURT.singlesSideline, -COURT.shortServiceLine, COURT.singlesSideline, -COURT.shortServiceLine);
  line(-COURT.singlesSideline, COURT.shortServiceLine, COURT.singlesSideline, COURT.shortServiceLine);
  line(0, -COURT.halfLength, 0, -COURT.shortServiceLine);
  line(0, COURT.shortServiceLine, 0, COURT.halfLength);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return texture;
}

/** 네트를 반투명 평면 대신 실제 그물 느낌의 격자 알파 텍스처로 만든다. */
function buildNetTexture(): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.clearRect(0, 0, size, size);
  ctx.strokeStyle = "rgba(255,255,255,0.85)";
  ctx.lineWidth = 1.4;
  const cell = 16;
  for (let x = 0; x <= size; x += cell) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, size);
    ctx.stroke();
  }
  for (let y = 0; y <= size; y += cell) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(size, y);
    ctx.stroke();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** 단식 코트 + 네트. 바닥/라인/네트 전부 텍스처 기반으로 만든다. */
export function buildCourt(): THREE.Group {
  const group = new THREE.Group();

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(GROUND_WIDTH, GROUND_LENGTH),
    new THREE.MeshStandardMaterial({ map: buildCourtFloorTexture(), roughness: 0.92 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  // 네트
  const netGroup = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b, roughness: 0.6, metalness: 0.2 });
  const postGeo = new THREE.CylinderGeometry(0.04, 0.04, COURT.netHeight + 0.1, 8);
  const postLeft = new THREE.Mesh(postGeo, postMat);
  postLeft.position.set(-COURT.singlesSideline - 0.2, (COURT.netHeight + 0.1) / 2, 0);
  postLeft.castShadow = true;
  const postRight = postLeft.clone();
  postRight.position.x = COURT.singlesSideline + 0.2;
  netGroup.add(postLeft, postRight);

  const netWidth = COURT.singlesSideline * 2 + 0.4;
  const netTexture = buildNetTexture();
  netTexture.repeat.set(netWidth / 0.35, COURT.netHeight / 0.35);
  const netMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(netWidth, COURT.netHeight),
    new THREE.MeshBasicMaterial({ map: netTexture, transparent: true, side: THREE.DoubleSide })
  );
  netMesh.position.set(0, COURT.netHeight / 2, 0);
  netGroup.add(netMesh);

  // 네트 상단 흰색 테이프 — 실제 배드민턴 네트처럼 위쪽 가장자리를 또렷하게 보이게 한다.
  const tape = new THREE.Mesh(
    new THREE.PlaneGeometry(netWidth, 0.045),
    new THREE.MeshStandardMaterial({ color: 0xffffff, side: THREE.DoubleSide })
  );
  tape.position.set(0, COURT.netHeight, 0);
  netGroup.add(tape);

  group.add(netGroup);

  group.add(buildArena());

  return group;
}

/**
 * 배경이 완전히 비어있지 않도록 하늘 그라디언트 + 간단한 관중석/펜스를 둔다.
 * 디테일은 최소화해서 드로우콜과 폴리곤을 적게 유지한다(스타일라이즈드 로우폴리 톤 유지).
 */
function buildArena(): THREE.Group {
  const group = new THREE.Group();

  const skyGeo = new THREE.SphereGeometry(45, 24, 16);
  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new THREE.Color(0x8fd0ff) },
      bottom: { value: new THREE.Color(0xdff4e8) },
    },
    vertexShader: "varying vec3 vPos;\nvoid main(){ vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
    fragmentShader:
      "varying vec3 vPos;\nuniform vec3 top;\nuniform vec3 bottom;\nvoid main(){ float h = clamp(normalize(vPos).y * 0.5 + 0.5, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, h), 1.0); }",
  });
  group.add(new THREE.Mesh(skyGeo, skyMat));

  // 펜스 4개를 하나의 지오메트리로 합쳐 드로우콜을 아낀다 (저사양 노트북 60fps 목표).
  // 스킬 컷씬 카메라가 코트 밖으로 꽤 멀리 나가는 경우(용신강림 x~4.5, 만리장성 궤도 반경 5.5,
  // 시공정지 z~13 안팎)가 있어, 펜스/관중석이 그 경로에 너무 가까우면 카메라가 뚫고 들어가 화면을
  // 뒤덮는 클리핑 버그가 생긴다. 알려진 모든 컷씬 카메라 궤적보다 충분히 바깥쪽에 둔다.
  const fenceMat = new THREE.MeshStandardMaterial({ color: 0x3f4b52, roughness: 0.8, metalness: 0.1 });
  const fenceHeight = 1.4;
  const fenceSideDist = COURT.singlesSideline + 12;
  const fenceEndDist = COURT.halfLength + 12;
  const fenceGeoms: THREE.BufferGeometry[] = [];
  function addFenceBox(w: number, h: number, d: number, x: number, z: number): void {
    const g = new THREE.BoxGeometry(w, h, d);
    g.translate(x, h / 2, z);
    fenceGeoms.push(g);
  }
  addFenceBox(fenceSideDist * 2 + 0.3, fenceHeight, 0.08, 0, -fenceEndDist);
  addFenceBox(fenceSideDist * 2 + 0.3, fenceHeight, 0.08, 0, fenceEndDist);
  addFenceBox(0.08, fenceHeight, fenceEndDist * 2 + 0.3, -fenceSideDist, 0);
  addFenceBox(0.08, fenceHeight, fenceEndDist * 2 + 0.3, fenceSideDist, 0);
  group.add(new THREE.Mesh(mergeGeometries(fenceGeoms), fenceMat));

  // 관중석도 하나의 메쉬로 합친다.
  const standDepth = 3.2;
  const standHeight = 2.6;
  const standMat = new THREE.MeshStandardMaterial({ color: 0xbfc9d1, roughness: 0.95 });
  const ringRadius = Math.max(fenceSideDist, fenceEndDist) + standDepth / 2 + 0.3;
  const segments = 14;
  const standGeoms: THREE.BufferGeometry[] = [];
  const placer = new THREE.Object3D();
  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const x = Math.cos(angle) * ringRadius;
    const z = Math.sin(angle) * ringRadius;
    placer.position.set(x, standHeight / 2, z);
    placer.lookAt(0, standHeight / 2, 0);
    placer.updateMatrix();
    const g = new THREE.BoxGeometry(5.2, standHeight, standDepth);
    g.applyMatrix4(placer.matrix);
    standGeoms.push(g);
  }
  group.add(new THREE.Mesh(mergeGeometries(standGeoms), standMat));

  return group;
}

export function buildLighting(): THREE.Group {
  const group = new THREE.Group();
  const hemi = new THREE.HemisphereLight(0xfff4e0, 0x1a2e20, 1.1);
  const sun = new THREE.DirectionalLight(0xffffff, 1.4);
  sun.position.set(4, 8, -3);
  sun.castShadow = true;
  group.add(hemi, sun);
  return group;
}
