# 크레딧 (CC0 / OFL 에셋 출처)

저작권 있는 캐릭터·로고·게임 에셋은 쓰지 않는다. 외부 에셋을 추가할 때마다 여기에 출처를 적는다.

## 폰트

- Ma Shan Zheng — OFL — https://fonts.google.com/specimen/Ma+Shan+Zheng (컷씬 한자 붓글씨 타이틀)
- Black Han Sans — OFL — https://fonts.google.com/specimen/Black+Han+Sans (컷씬 한글 스킬명)
- 두 폰트 모두 `client/public/fonts/`에 자체 호스팅

## 3D 모델 / 텍스처

- **캐릭터 모델** — Kenney "Mini Characters" (버전 2.0) — CC0 — 제작자 Kenney (www.kenney.nl)
  - 출처: https://opengameart.org/content/mini-characters (OpenGameArt 미러, 원본 kenney.nl)
  - 라이선스 원문: "License: (Creative Commons Zero, CC0) ... You can use this content for personal, educational, and commercial purposes. Support by crediting 'Kenney' or 'www.kenney.nl' (this is not a requirement)"
  - 파일: `client/public/assets/models/characters/character-{male,female}-{a,b}.glb`
  - `gltf-transform optimize`(meshopt 압축, 텍스처 임베드)로 재압축해 용량을 약 70% 줄임
  - 포함된 애니메이션 클립: idle, walk, sprint, jump, fall, crouch, attack-melee-right/left, attack-kick-right/left, emote-yes/no 등 31종 (스포츠 전용 스윙 클립은 없어 attack-melee 계열을 베이스로 절차적 회전을 덧입혀 포핸드/백핸드/스매시로 적용)
  - 참고: 톤이 "둥글둥글한 5등신"보다는 Kenney 특유의 각진 블록 스타일에 가까움 — CC0 확실성과 즉시 쓸 수 있는 애니메이션을 우선해 선택. 추후 더 둥근 커스텀/유료 모델로 교체하면 아트 디렉션에 더 잘 맞을 것

- **HDRI (하늘/환경광)** — "Qwantani Noon Pure Sky" — CC0 — Poly Haven
  - 출처: https://polyhaven.com/a/qwantani_noon_puresky
  - 파일: `client/public/assets/hdri/sky-day.hdr` (1k 해상도, 1.04MB)
  - Poly Haven 공개 API로 MD5 체크섬 검증 완료

- **파티클 텍스처** — Kenney "Particle Pack" (버전 1.1) — CC0 — 제작자 Kenney Vleugels (www.kenney.nl)
  - 라이선스: `client/public/assets/vfx/LICENSE.txt`에 원본 포함 — "License (Creative Commons Zero, CC0) ... Credit (Kenney or www.kenney.nl) would be nice but is not mandatory."
  - 파일: `client/public/assets/vfx/*.png` (spark, flame, smoke, magic, light, star, trace, twirl 등)

## 사운드

- 효과음 교체 작업 진행 중 (CC0 소스에서 조사 중, 완료되는 대로 이 섹션에 추가 예정). 그 전까지는 기존 WebAudio 합성 효과음을 유지한다.
