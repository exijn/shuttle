import { io, type Socket } from "socket.io-client";
import {
  ClientEvents,
  ServerEvents,
  type CreateRoomPayload,
  type JoinRoomPayload,
  type MatchOptions,
  type RoomCreatedPayload,
  type RoomErrorPayload,
  type RoomJoinedPayload,
} from "@shuttle/shared";
import { APPEARANCES } from "./appearances.js";

export type LobbyResult =
  | { mode: "cpu"; options: MatchOptions }
  | { mode: "online"; socket: Socket; joined: RoomJoinedPayload };

/** 임시 UI: 닉네임, 외형, 방 만들기/참가하기/CPU 연습만 제공한다. */
export class Lobby {
  private root: HTMLDivElement;
  private appearanceId = APPEARANCES[0]!.id;

  constructor(
    private parent: HTMLElement,
    private onReady: (result: LobbyResult) => void
  ) {
    this.root = document.createElement("div");
    this.root.style.cssText =
      "position:absolute;inset:0;display:flex;align-items:center;justify-content:center;" +
      "background:rgba(6,16,10,0.92);color:#fff;font-family:system-ui,sans-serif;z-index:50;";
    this.parent.appendChild(this.root);
    this.renderMain();
  }

  private clear(): void {
    this.root.innerHTML = "";
  }

  private card(): HTMLDivElement {
    const card = document.createElement("div");
    card.style.cssText = "background:#132a1c;padding:28px 32px;border-radius:16px;min-width:360px;display:flex;flex-direction:column;gap:14px;";
    this.root.appendChild(card);
    return card;
  }

  private styledInput(placeholder: string, value: string): HTMLInputElement {
    const input = document.createElement("input");
    input.placeholder = placeholder;
    input.value = value;
    input.style.cssText = "padding:10px 12px;border-radius:8px;border:none;font-size:15px;";
    return input;
  }

  private styledButton(label: string, primary = false): HTMLButtonElement {
    const btn = document.createElement("button");
    btn.textContent = label;
    btn.style.cssText =
      `padding:12px 16px;border-radius:10px;border:none;font-size:16px;cursor:pointer;` +
      (primary ? "background:#4fd1b3;color:#06160a;font-weight:700;" : "background:#2a4536;color:#fff;");
    return btn;
  }

  private renderMain(): void {
    this.clear();
    const card = this.card();

    const title = document.createElement("h1");
    title.textContent = "🏸 셔틀";
    title.style.cssText = "margin:0 0 4px 0;font-size:28px;";
    card.appendChild(title);

    const nickInput = this.styledInput("닉네임", "플레이어" + Math.floor(Math.random() * 1000));
    card.appendChild(nickInput);

    const appearanceRow = document.createElement("div");
    appearanceRow.style.cssText = "display:flex;gap:8px;";
    for (const a of APPEARANCES) {
      const swatch = document.createElement("button");
      swatch.title = a.label;
      swatch.style.cssText = `width:36px;height:36px;border-radius:50%;border:3px solid ${a.id === this.appearanceId ? "#fff" : "transparent"};background:${a.outfitColor};cursor:pointer;`;
      swatch.addEventListener("click", () => {
        this.appearanceId = a.id;
        for (const el of Array.from(appearanceRow.children) as HTMLElement[]) el.style.borderColor = "transparent";
        swatch.style.borderColor = "#fff";
      });
      appearanceRow.appendChild(swatch);
    }
    card.appendChild(appearanceRow);

    const targetSelect = document.createElement("select");
    targetSelect.style.cssText = "padding:8px;border-radius:8px;";
    for (const n of [5, 7, 11, 15, 21]) {
      const opt = document.createElement("option");
      opt.value = String(n);
      opt.textContent = `${n}점`;
      if (n === 7) opt.selected = true;
      targetSelect.appendChild(opt);
    }
    const deuceLabel = document.createElement("label");
    deuceLabel.style.cssText = "display:flex;align-items:center;gap:6px;";
    const deuceCheckbox = document.createElement("input");
    deuceCheckbox.type = "checkbox";
    deuceLabel.append(deuceCheckbox, "듀스 켜기");
    const optionsRow = document.createElement("div");
    optionsRow.style.cssText = "display:flex;align-items:center;gap:12px;";
    optionsRow.append(targetSelect, deuceLabel);
    card.appendChild(optionsRow);

    const createBtn = this.styledButton("방 만들기", true);
    createBtn.dataset.testid = "create-room-btn";
    const joinRow = document.createElement("div");
    joinRow.style.cssText = "display:flex;gap:8px;";
    const codeInput = this.styledInput("방 코드 (4자리)", "");
    codeInput.style.flex = "1";
    codeInput.maxLength = 4;
    codeInput.dataset.testid = "join-code-input";
    const joinBtn = this.styledButton("참가하기");
    joinBtn.dataset.testid = "join-room-btn";
    joinRow.append(codeInput, joinBtn);
    const cpuBtn = this.styledButton("CPU와 연습");
    cpuBtn.dataset.testid = "cpu-practice-btn";

    card.append(createBtn, joinRow, cpuBtn);

    const status = document.createElement("div");
    status.style.cssText = "font-size:13px;color:#ffb3b3;min-height:18px;";
    card.appendChild(status);

    const getOptions = (): MatchOptions => ({
      targetPoints: Number(targetSelect.value) as MatchOptions["targetPoints"],
      deuce: deuceCheckbox.checked,
    });

    cpuBtn.addEventListener("click", () => {
      this.onReady({ mode: "cpu", options: getOptions() });
    });

    createBtn.addEventListener("click", () => {
      const nickname = nickInput.value.trim() || "플레이어";
      const socket = io({ transports: ["websocket", "polling"] });
      const payload: CreateRoomPayload = { nickname, appearanceId: this.appearanceId, options: getOptions() };
      socket.on(ServerEvents.RoomCreated, (resp: RoomCreatedPayload) => {
        this.renderWaiting(resp.code);
      });
      socket.on(ServerEvents.RoomJoined, (resp: RoomJoinedPayload) => {
        this.onReady({ mode: "online", socket, joined: resp });
      });
      socket.on(ServerEvents.RoomError, (err: RoomErrorPayload) => {
        status.textContent = err.message;
      });
      socket.emit(ClientEvents.CreateRoom, payload);
    });

    joinBtn.addEventListener("click", () => {
      const nickname = nickInput.value.trim() || "플레이어";
      const code = codeInput.value.trim().toUpperCase();
      if (code.length !== 4) {
        status.textContent = "4자리 코드를 입력해 주세요.";
        return;
      }
      const socket = io({ transports: ["websocket", "polling"] });
      const payload: JoinRoomPayload = { code, nickname, appearanceId: this.appearanceId };
      socket.on(ServerEvents.RoomJoined, (resp: RoomJoinedPayload) => {
        this.onReady({ mode: "online", socket, joined: resp });
      });
      socket.on(ServerEvents.RoomError, (err: RoomErrorPayload) => {
        status.textContent = err.message;
        socket.disconnect();
      });
      socket.emit(ClientEvents.JoinRoom, payload);
    });
  }

  private renderWaiting(code: string): void {
    this.clear();
    const card = this.card();
    const title = document.createElement("h2");
    title.textContent = "상대를 기다리는 중...";
    title.style.margin = "0";
    const codeEl = document.createElement("div");
    codeEl.textContent = code;
    codeEl.dataset.testid = "room-code-display";
    codeEl.style.cssText = "font-size:48px;font-weight:800;letter-spacing:6px;text-align:center;color:#4fd1b3;";
    const hint = document.createElement("div");
    hint.textContent = "친구에게 이 코드를 알려주세요.";
    hint.style.cssText = "font-size:13px;opacity:0.8;";
    card.append(title, codeEl, hint);
  }

  hide(): void {
    this.root.remove();
  }
}
