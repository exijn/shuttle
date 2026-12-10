#!/usr/bin/env node
// 서버 최초 세팅이 끝난 뒤의 일상 배포. Windows PowerShell에서도 동작하도록 Node로 작성.
// execFileSync로 인자 배열을 직접 넘겨서, Windows cmd.exe가 따옴표/&&/$(...)를 깨뜨리는 문제를 피한다.
// 최초 1회 세팅은 deploy/README.md를 따른다.
import { execFileSync } from "node:child_process";

const HOST = "inryeok-old";
const REMOTE_DIR = "/opt/shuttle";

function runLocal(cmd, args) {
  console.log(`$ ${cmd} ${args.join(" ")}`);
  return execFileSync(cmd, args, { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8" }).trim();
}

function ssh(remoteCmd) {
  console.log(`$ ssh ${HOST} '${remoteCmd}'`);
  return execFileSync("ssh", ["-o", "BatchMode=yes", "-o", "ConnectTimeout=10", HOST, remoteCmd], {
    stdio: ["ignore", "pipe", "inherit"],
    encoding: "utf8",
  }).trim();
}

function main() {
  const localSha = runLocal("git", ["rev-parse", "--short", "HEAD"]);
  console.log(`[deploy] local HEAD = ${localSha}`);

  console.log("[deploy] pulling + rebuilding on server...");
  ssh(`cd ${REMOTE_DIR} && git pull --ff-only && GIT_SHA=$(git rev-parse --short HEAD) docker compose up -d --build shuttle`);

  console.log("[deploy] checking /healthz...");
  const healthRaw = ssh("curl -fsS http://127.0.0.1:3100/healthz");
  let health;
  try {
    health = JSON.parse(healthRaw);
  } catch {
    console.error(`[deploy] /healthz did not return JSON: ${healthRaw}`);
    process.exit(1);
  }

  if (health.sha !== localSha) {
    console.error(`[deploy] SHA mismatch: local=${localSha} deployed=${health.sha}`);
    process.exit(1);
  }

  console.log(`[deploy] OK — https://shuttle.exijn.com is running ${health.sha}`);
}

main();
