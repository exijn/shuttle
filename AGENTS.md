# AGENTS.md — 셔틀 (Shuttle)

이 문서는 Claude, Codex 등 모든 코딩 에이전트가 작업 전에 읽는 기준 문서다.
게임 기획의 세부 결정은 `docs/GAME_DESIGN.md`에 있다. 두 문서와 다른 방향으로 작업하지 않는다.
방향을 바꿔야 하면 코드보다 문서를 먼저 고치고, 사용자에게 확인받은 내용만 반영한다.

## 프로젝트 한 줄 요약

친구와 각자 노트북으로 접속해 1:1로 붙는 캐주얼 3D 배드민턴.
기본 플레이는 쉽고 귀엽게, 스킬은 "저거 반칙 아니야?" 소리가 나올 만큼 사기적이고 화려하게.

- 서비스 주소: https://shuttle.exijn.com
- 레포: https://github.com/exijn/shuttle (개인 토이 프로젝트)

## 작업 규칙

- **PR과 이슈를 만들지 않는다.** 작업이 끝나면 `main`에 바로 commit, push 한다.
- push 전에 아래 검사를 모두 통과시킨다. 하나라도 실패하면 push하지 말고 사용자에게 보고한다.
  `npm run typecheck` · `npm run lint` · `npm test` · `npm run build`
  (스크립트가 아직 없으면 만들 때 이 이름을 쓴다.)
- 커밋은 작은 단위로, 메시지는 한국어로 무엇을 바꿨는지 쓴다. 예: `자동 이동과 샷 예약 추가`
- 밸런스 수치(샷 속도, 비행 시간, 판정 범위, 스킬 지속 시간 등)는 코드에 흩뿌리지 않고 `shared/balance.ts` 한 곳에 모은다.
- 플레이 느낌이 바뀌는 변경(수치, 조작, 판정)은 작업 후 무엇이 어떻게 달라졌는지 사용자에게 짧게 알린다.
- 저작권 있는 캐릭터·로고·게임 에셋(닌텐도 Mii 등)을 쓰지 않는다. 외부 에셋은 CC0 등 라이선스가 확인된 것만 쓰고 `docs/CREDITS.md`에 출처를 적는다.
- 비밀값(SSH 키, 토큰)은 레포와 문서에 절대 넣지 않는다.

## 우선순위 (현재)

1. **핵심 기능 먼저.** 지금 UI는 임시다. UI/UX 전면 개편은 핵심 기능이 다 돌아간 뒤에 한다.
2. 진행 순서
   1. 팔다리 있는 로우폴리 캐릭터와 동작 (달리기, 포핸드, 백핸드, 점프 스매시, 경직, 당황)
   2. 자동 이동 + 샷 예약 + 방향키 코스 조준
   3. 스킬 시스템 (누르면 발동, 수비 스킬은 상대 컷씬 뒤에 이어서 재생)
   4. 첫 스킬 4개: 용신강림, 만리장성, 시공정지, 태극권 고수 (고퀄리티 3D 컷씬)
   5. 서버 대전 (방 코드, 서버 판정, 컷씬 동기화)
   6. **품질 QA** — 새 기능 추가 없이, 지금까지 만든 것의 비주얼/애니메이션/연출을 다듬는다.
      완료 기준: P0/P1 이슈 0건, 콘솔 에러 0건, 스크린샷 세트 리뷰 완료 (`docs/QA.md`)
   7. 나머지 스킬 확장
   8. UI/UX 전면 개편
3. CPU 상대 연습 모드는 계속 유지한다. 혼자서도 테스트할 수 있어야 한다.

## 기술 스택

- 언어: TypeScript (client, server, shared 전부)
- 클라이언트: Vite + Three.js. 컷씬은 후처리(블룸), 셰이더, GPU 파티클 사용
- 서버: Node.js + Socket.io. **서버가 판정의 기준**이다 (셔틀 궤적, 득점, 스킬 결과)
- 공유 코드: `shared/` (밸런스 수치, 타입, 소켓 이벤트 정의, 궤적 계산)
- 실행: Node 서버 하나가 빌드된 클라이언트 정적 파일과 Socket.io를 함께 서빙

```
client/   게임 화면, 3D 렌더링, 컷씬
server/   방 관리, 게임 시뮬레이션, 판정
shared/   balance.ts, 타입, 이벤트, 물리 계산
deploy/   nginx 설정, 서버 최초 세팅 스크립트
docs/     GAME_DESIGN.md, CREDITS.md
```

## 배포

CI/CD와 GitHub Secrets는 쓰지 않는다. 에이전트(Claude Code CLI, Codex)가 사용자 PC에서 SSH로 직접 배포한다.
배포는 사용자가 요청했을 때만 한다. push와 배포는 별개다.
서버 정보, SSH 접속 방법, 작업 규칙은 [`docs/SERVER.md`](docs/SERVER.md)를 따른다.

- 서버: EggHosting VPS, Ubuntu, Docker Compose, Nginx, Certbot
- SSH: `ssh inryeok-old` (ubuntu@210.207.108.202)
- 배포 경로: `/opt/shuttle`
- 컨테이너 포트: `127.0.0.1:3100` (외부 노출 금지, Nginx를 통해서만 접근)
- 도메인: `shuttle.exijn.com` → A 레코드 210.207.108.202 (가비아 DNS)
- 같은 서버에 다른 서비스가 있다 (gujigi, damapan, minecraft). 다른 서비스의 파일, 컨테이너, Nginx 설정을 건드리지 않는다.
- 컨테이너 메모리 제한은 512MB 이하로 둔다 (서버 RAM 4GB를 여러 서비스가 나눠 씀).

배포 명령:

```bash
ssh inryeok-old 'cd /opt/shuttle && git pull && docker compose up -d --build && curl -fsS http://127.0.0.1:3100/healthz'
```

- 서버는 `/healthz`에서 버전(git SHA)을 돌려준다. 배포 후 이 값이 방금 push한 SHA와 같은지 확인한다.
- 최초 1회 세팅(클론, Nginx 설정, Certbot 발급) 절차는 `deploy/README.md`에 둔다.
