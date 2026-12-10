# 서버 정보 — 셔틀 (Shuttle)

이 문서는 배포 대상 서버의 사실 정보와, 에이전트(Claude Code CLI, Codex)가 SSH로 작업할 때 지킬 규칙을 적는다.
실제 서버 상태가 이 문서와 다르면 **실제 상태를 믿는다.**

## 서버 정보

- 제공: EggHosting VPS
- 호스트명: `inreok-bot-cloud`
- 퍼블릭 IP: `210.207.108.202`
- SSH 포트: 22
- 사용자: `ubuntu`
- SSH 별칭: `inryeok-old` (로컬 `$env:USERPROFILE\.ssh\config`에 설정되어 있음)
- 로컬 환경: Windows + PowerShell

## 원격 명령 실행 방법

항상 **1회성, 비대화형**으로 실행한다. 예:

```bash
ssh -o BatchMode=yes -o ConnectTimeout=10 inryeok-old "hostname && whoami"
```

별칭이 실패하면 아래로 대체:

```bash
ssh -o BatchMode=yes -o ConnectTimeout=10 ubuntu@210.207.108.202 "hostname && whoami"
```

## 규칙

- 기존 로컬 SSH 인증만 쓴다. 새 키를 만들거나 인증 설정을 바꾸지 않는다. 개인키, 비밀번호, 토큰, 시크릿을 출력하거나 전송하지 않는다
- 작업 전에 SSH가 되는지, 대상(호스트명/IP/사용자)이 맞는지 먼저 확인한다. 문서와 실제 서버 상태가 다르면 실제 상태를 믿는다
- 호스트 키 검증을 끄지 않는다. 사용자가 요청하지 않으면 방화벽이나 SSH 설정을 바꾸지 않는다
- 요청받지 않은 패키지 설치나 시스템 업그레이드를 하지 않는다. 기존 서비스를 멈추거나 재시작하거나 지우지 않는다 (reload는 가능, restart는 지양). 기존 데이터와 Docker 볼륨을 보존한다
- 운영 환경을 바꾸기 전에는 영향 범위와 롤백 방법을 먼저 확인한다. 읽기만으로 충분하면 읽기만 한다. 작업에 필요한 만큼만 바꾼다
- 실행하지 않은 검사를 했다고 말하지 않는다

## 같은 서버의 다른 서비스 (건드리지 않음)

- `gujigi` — `/opt/gujigi`
- `minecraft` — `/opt/minecraft`
- `damapan` — systemd + nginx로 운영

이 서비스들의 파일, 컨테이너, systemd 유닛, nginx 설정을 수정·삭제·재시작하지 않는다.

## 셔틀 배포 경로

- 레포 클론 위치: `/opt/shuttle`
- 컨테이너 바인드: `127.0.0.1:3100:3100` (외부에 직접 노출하지 않고 nginx를 통해서만 접근)
- 도메인: `shuttle.exijn.com` (가비아 DNS, A 레코드가 `210.207.108.202`를 가리켜야 함)
- 상세 배포 절차는 [`../AGENTS.md`](../AGENTS.md)의 배포 섹션과 [`../deploy/README.md`](../deploy/README.md) 참고
