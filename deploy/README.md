# 배포 — 최초 1회 서버 세팅

사전 조건과 규칙은 [`../docs/SERVER.md`](../docs/SERVER.md)를 먼저 읽는다. 아래는 서버에 `/opt/shuttle`을 처음 세팅할 때만 하는 작업이다. 이후 배포는 `npm run deploy` (`deploy/deploy.mjs`)로 한다.

## 1. 읽기 전용 조사

작업 전에 서버 상태를 먼저 확인한다 (바꾸지 않음):

```bash
ssh -o BatchMode=yes inryeok-old "docker ps && docker compose ls && ss -tuln && ls /etc/nginx/sites-enabled && which certbot && free -h && df -h"
```

- 3100 포트가 비어 있는지 확인한다. 이미 쓰이고 있으면 `compose.yml`과 nginx conf의 포트를 다음 빈 포트로 바꾼다.
- nginx, certbot, docker(compose 플러그인)가 모두 있는지 확인한다. 하나라도 없으면 설치하지 말고 사용자에게 보고한다.

## 2. 디렉터리와 클론

```bash
ssh -o BatchMode=yes inryeok-old "sudo mkdir -p /opt/shuttle && sudo chown ubuntu:ubuntu /opt/shuttle"
ssh -o BatchMode=yes inryeok-old "git clone https://github.com/exijn/shuttle.git /opt/shuttle"
```

sudo가 비밀번호를 요구하면 멈추고 사용자에게 물어본다.

## 3. nginx 설정

```bash
ssh -o BatchMode=yes inryeok-old "sudo cp -a /etc/nginx /etc/nginx.bak-shuttle-$(date +%Y%m%d)"
scp deploy/nginx/shuttle.exijn.com.conf inryeok-old:/tmp/shuttle.exijn.com.conf
ssh -o BatchMode=yes inryeok-old "sudo mv /tmp/shuttle.exijn.com.conf /etc/nginx/sites-available/shuttle.exijn.com.conf && sudo ln -sf /etc/nginx/sites-available/shuttle.exijn.com.conf /etc/nginx/sites-enabled/shuttle.exijn.com.conf && sudo nginx -t"
```

`nginx -t`가 실패하면 심링크를 지우고 보고한다. 성공하면:

```bash
ssh -o BatchMode=yes inryeok-old "sudo systemctl reload nginx"
```

(reload만 쓴다. restart 금지 — 다른 서비스 영향 방지)

## 4. 인증서

```bash
ssh -o BatchMode=yes inryeok-old "sudo certbot --nginx -d shuttle.exijn.com --redirect --non-interactive --agree-tos"
```

certbot 계정이 없으면 `--register-unsafely-without-email`을 추가한다.

## 5. 최초 기동

```bash
ssh -o BatchMode=yes inryeok-old "cd /opt/shuttle && GIT_SHA=$(git rev-parse --short HEAD) docker compose up -d --build"
ssh -o BatchMode=yes inryeok-old "curl -fsS http://127.0.0.1:3100/healthz"
```

## 6. 확인

- `https://shuttle.exijn.com/healthz`가 `{ ok: true, sha: "..." }`를 반환하는지
- 다른 서비스(gujigi, minecraft, damapan)의 컨테이너/상태가 조사 시점과 같은지 다시 확인
