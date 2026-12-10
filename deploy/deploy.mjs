#!/usr/bin/env node
// 서버 최초 세팅이 끝난 뒤의 일상 배포. Windows PowerShell에서도 동작하도록 Node로 작성.
// 최초 1회 세팅은 deploy/README.md를 따른다.
import { execSync } from "node:child_process";

const HOST = "inryeok-old";
const REMOTE_DIR = "/opt/shuttle";

function run(cmd, opts = {}) {
  console.log(`$ ${cmd}`);
  return execSync(cmd, { stdio: ["ignore", "pipe", "inherit"], encoding: "utf8", ...opts }).trim();
}

function ssh(remoteCmd) {
  const escaped = remoteCmd.replace(/'/g, `'\\''`);
  return run(`ssh -o BatchMode=yes -o ConnectTimeout=10 ${HOST} '${escaped}'`);
}

function main() {
  const localSha = run("git rev-parse --short HEAD");
  console.log(`[deploy] local HEAD = ${localSha}`);

  console.log("[deploy] pulling + rebuilding on server...");
  ssh(
    `cd ${REMOTE_DIR} && git pull --ff-only && GIT_SHA=$(git rev-parse --short HEAD) docker compose up -d --build shuttle`
  );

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
