import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { COURT } from "@shuttle/shared";

/** 단식 코트 + 네트 placeholder. 파스텔 로우폴리 톤. */
export function buildCourt(): THREE.Group {
  const group = new THREE.Group();

  const groundWidth = COURT.singlesSideline * 2 + 2;
  const groundLength = COURT.halfLength * 2 + 2;
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(groundWidth, groundLength),
    new THREE.MeshStandardMaterial({ color: 0x4caf7d, roughness: 0.9 })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  group.add(ground);

  const lineMat = new THREE.LineBasicMaterial({ color: 0xffffff });
  const lines: [THREE.Vector3, THREE.Vector3][] = [
    // 사이드라인
    [new THREE.Vector3(-COURT.singlesSideline, 0.01, -COURT.halfLength), new THREE.Vector3(-COURT.singlesSideline, 0.01, COURT.halfLength)],
    [new THREE.Vector3(COURT.singlesSideline, 0.01, -COURT.halfLength), new THREE.Vector3(COURT.singlesSideline, 0.01, COURT.halfLength)],
    // 베이스라인
    [new THREE.Vector3(-COURT.singlesSideline, 0.01, -COURT.halfLength), new THREE.Vector3(COURT.singlesSideline, 0.01, -COURT.halfLength)],
    [new THREE.Vector3(-COURT.singlesSideline, 0.01, COURT.halfLength), new THREE.Vector3(COURT.singlesSideline, 0.01, COURT.halfLength)],
    // 쇼트 서비스 라인
    [new THREE.Vector3(-COURT.singlesSideline, 0.01, -COURT.shortServiceLine), new THREE.Vector3(COURT.singlesSideline, 0.01, -COURT.shortServiceLine)],
    [new THREE.Vector3(-COURT.singlesSideline, 0.01, COURT.shortServiceLine), new THREE.Vector3(COURT.singlesSideline, 0.01, COURT.shortServiceLine)],
    // 중앙 서비스 분할선
    [new THREE.Vector3(0, 0.01, -COURT.halfLength), new THREE.Vector3(0, 0.01, -COURT.shortServiceLine)],
    [new THREE.Vector3(0, 0.01, COURT.shortServiceLine), new THREE.Vector3(0, 0.01, COURT.halfLength)],
  ];
  for (const [a, b] of lines) {
    const geo = new THREE.BufferGeometry().setFromPoints([a, b]);
    group.add(new THREE.Line(geo, lineMat));
  }

  // 네트
  const netGroup = new THREE.Group();
  const postMat = new THREE.MeshStandardMaterial({ color: 0x2b2b2b });
  const postGeo = new THREE.CylinderGeometry(0.04, 0.04, COURT.netHeight + 0.1, 8);
  const postLeft = new THREE.Mesh(postGeo, postMat);
  postLeft.position.set(-COURT.singlesSideline - 0.2, (COURT.netHeight + 0.1) / 2, 0);
  const postRight = postLeft.clone();
  postRight.position.x = COURT.singlesSideline + 0.2;
  netGroup.add(postLeft, postRight);

  const netWidth = COURT.singlesSideline * 2 + 0.4;
  const netMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(netWidth, COURT.netHeight),
    new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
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
