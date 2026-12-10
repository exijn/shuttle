import type { Server as SocketIOServer, Socket } from "socket.io";
import {
  ClientEvents,
  ServerEvents,
  NETWORK,
  createMatch,
  setReservation,
  setSkillPick,
  setSkillPress,
  step,
  type CreateRoomPayload,
  type JoinRoomPayload,
  type MatchOptions,
  type MatchState,
  type PickSkillsPayload,
  type PlayerSide,
  type ReservePayload,
  type RoomCreatedPayload,
  type RoomErrorPayload,
  type RoomJoinedPayload,
  type SimEvent,
  type SkillPressPayload,
  type SnapshotPayload,
} from "@shuttle/shared";

interface RoomPlayer {
  socket: Socket;
  nickname: string;
  appearanceId: string;
  connected: boolean;
}

interface Room {
  code: string;
  options: MatchOptions;
  players: Partial<Record<PlayerSide, RoomPlayer>>;
  state: MatchState | null;
  pendingEvents: SimEvent[];
  snapshotCounter: number;
  tickHandle: ReturnType<typeof setInterval> | null;
  emptyTimer: ReturnType<typeof setTimeout> | null;
}

const rooms = new Map<string, Room>();
// 헷갈리는 I, O, 0, 1은 뺀다.
const CODE_CHARS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

function generateCode(): string {
  let code: string;
  do {
    code = Array.from({ length: 4 }, () => CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)]).join("");
  } while (rooms.has(code));
  return code;
}

function otherSide(side: PlayerSide): PlayerSide {
  return side === "home" ? "away" : "home";
}

const TICK_MS = 1000 / NETWORK.tickRateHz;
const SNAPSHOT_EVERY_N_TICKS = Math.max(1, Math.round(NETWORK.tickRateHz / NETWORK.snapshotRateHz));

function bothConnected(room: Room): boolean {
  return Boolean(room.players.home?.connected && room.players.away?.connected);
}

function broadcastSnapshot(room: Room): void {
  if (!room.state) return;
  const payload: SnapshotPayload = { state: room.state, events: room.pendingEvents, serverTime: Date.now() };
  room.pendingEvents = [];
  room.players.home?.socket.emit(ServerEvents.Snapshot, payload);
  room.players.away?.socket.emit(ServerEvents.Snapshot, payload);
}

function tickRoom(room: Room): void {
  if (!room.state) return;
  const { state, events } = step(room.state, TICK_MS / 1000);
  room.state = state;
  room.pendingEvents.push(...events);
  room.snapshotCounter++;
  if (room.snapshotCounter >= SNAPSHOT_EVERY_N_TICKS) {
    room.snapshotCounter = 0;
    broadcastSnapshot(room);
  }
}

function pauseRoom(room: Room): void {
  if (room.tickHandle) {
    clearInterval(room.tickHandle);
    room.tickHandle = null;
  }
}

function resumeOrStartRoom(room: Room): void {
  if (room.tickHandle) return;
  if (!room.state) {
    room.state = createMatch(room.options, "home");
    room.pendingEvents = [];
    room.snapshotCounter = 0;
  }
  room.tickHandle = setInterval(() => tickRoom(room), TICK_MS);
}

function destroyRoom(code: string): void {
  const room = rooms.get(code);
  if (!room) return;
  pauseRoom(room);
  if (room.emptyTimer) clearTimeout(room.emptyTimer);
  rooms.delete(code);
  console.log(`[shuttle] room closed code=${code}`);
}

export function registerRoomHandlers(io: SocketIOServer): void {
  io.on("connection", (socket: Socket) => {
    let joinedCode: string | null = null;
    let mySide: PlayerSide | null = null;

    socket.on(ClientEvents.CreateRoom, (payload: CreateRoomPayload) => {
      const code = generateCode();
      const room: Room = {
        code,
        options: payload.options,
        players: {
          home: { socket, nickname: payload.nickname, appearanceId: payload.appearanceId, connected: true },
        },
        state: null,
        pendingEvents: [],
        snapshotCounter: 0,
        tickHandle: null,
        emptyTimer: null,
      };
      rooms.set(code, room);
      joinedCode = code;
      mySide = "home";
      socket.join(code);
      const resp: RoomCreatedPayload = { code, side: "home" };
      socket.emit(ServerEvents.RoomCreated, resp);
      console.log(`[shuttle] room created code=${code}`);
    });

    socket.on(ClientEvents.JoinRoom, (payload: JoinRoomPayload) => {
      const room = rooms.get(payload.code.toUpperCase().trim());
      if (!room) {
        const err: RoomErrorPayload = { message: "방을 찾을 수 없어요." };
        socket.emit(ServerEvents.RoomError, err);
        return;
      }

      // 빈 자리 또는 끊어진 자리를 채운다 (재접속 지원)
      let side: PlayerSide | null = null;
      if (!room.players.away || !room.players.away.connected) side = "away";
      else if (!room.players.home || !room.players.home.connected) side = "home";

      if (!side) {
        const err: RoomErrorPayload = { message: "방이 이미 가득 찼어요." };
        socket.emit(ServerEvents.RoomError, err);
        return;
      }

      room.players[side] = { socket, nickname: payload.nickname, appearanceId: payload.appearanceId, connected: true };
      joinedCode = room.code;
      mySide = side;
      socket.join(room.code);

      if (room.emptyTimer) {
        clearTimeout(room.emptyTimer);
        room.emptyTimer = null;
      }

      if (bothConnected(room)) {
        const home = room.players.home!;
        const away = room.players.away!;
        const homeResp: RoomJoinedPayload = {
          code: room.code,
          side: "home",
          nickname: home.nickname,
          appearanceId: home.appearanceId,
          opponentNickname: away.nickname,
          opponentAppearanceId: away.appearanceId,
          options: room.options,
        };
        const awayResp: RoomJoinedPayload = {
          code: room.code,
          side: "away",
          nickname: away.nickname,
          appearanceId: away.appearanceId,
          opponentNickname: home.nickname,
          opponentAppearanceId: home.appearanceId,
          options: room.options,
        };
        home.socket.emit(ServerEvents.RoomJoined, homeResp);
        away.socket.emit(ServerEvents.RoomJoined, awayResp);
        resumeOrStartRoom(room);
        console.log(`[shuttle] match start/resume room=${room.code}`);
      }
    });

    socket.on(ClientEvents.Reserve, (payload: ReservePayload) => {
      if (!joinedCode || !mySide) return;
      const room = rooms.get(joinedCode);
      if (!room?.state) return;
      room.state = setReservation(room.state, mySide, payload.reservation);
    });

    socket.on(ClientEvents.PickSkills, (payload: PickSkillsPayload) => {
      if (!joinedCode || !mySide) return;
      const room = rooms.get(joinedCode);
      if (!room?.state) return;
      room.state = setSkillPick(room.state, mySide, payload.skillIds);
    });

    socket.on(ClientEvents.SkillPress, (payload: SkillPressPayload) => {
      if (!joinedCode || !mySide) return;
      const room = rooms.get(joinedCode);
      if (!room?.state) return;
      room.state = setSkillPress(room.state, mySide, payload.skillId);
    });

    socket.on(ClientEvents.Rematch, () => {
      if (!joinedCode) return;
      const room = rooms.get(joinedCode);
      if (!room || !bothConnected(room)) return;
      pauseRoom(room);
      room.state = null;
      resumeOrStartRoom(room);
    });

    socket.on("disconnect", () => {
      if (!joinedCode || !mySide) return;
      const room = rooms.get(joinedCode);
      if (!room) return;
      const player = room.players[mySide];
      if (player) player.connected = false;
      pauseRoom(room);
      room.players[otherSide(mySide)]?.socket.emit(ServerEvents.OpponentLeft, {});

      const code = room.code;
      room.emptyTimer = setTimeout(() => {
        destroyRoom(code);
      }, NETWORK.disconnectGraceSeconds * 1000);
    });
  });
}
