import * as THREE from "three";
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

  const netMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(COURT.singlesSideline * 2 + 0.4, COURT.netHeight),
    new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  netMesh.position.set(0, COURT.netHeight / 2, 0);
  netGroup.add(netMesh);
  group.add(netGroup);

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
