import type { MatchOptions, PlayerSide, SkillId, ShotReservation } from "./types.js";
import type { MatchState, SimEvent } from "./sim.js";

/** 클라이언트 → 서버 소켓 이벤트 */
export const ClientEvents = {
  CreateRoom: "room:create",
  JoinRoom: "room:join",
  PracticeCpu: "room:practiceCpu",
  SetAppearance: "player:setAppearance",
  PickSkills: "player:pickSkills",
  Reserve: "player:reserve",
  SkillPress: "player:skillPress",
  Rematch: "room:rematch",
} as const;

/** 서버 → 클라이언트 소켓 이벤트 */
export const ServerEvents = {
  RoomCreated: "room:created",
  RoomJoined: "room:joined",
  RoomError: "room:error",
  OpponentLeft: "room:opponentLeft",
  SkillPickPhase: "match:skillPickPhase",
  Snapshot: "match:snapshot",
  RallyEnd: "match:rallyEnd",
  SetEnd: "match:setEnd",
  MatchEnd: "match:matchEnd",
  SkillCast: "match:skillCast",
  SkillResult: "match:skillResult",
} as const;

export interface CreateRoomPayload {
  nickname: string;
  appearanceId: string;
  options: MatchOptions;
}

export interface JoinRoomPayload {
  code: string;
  nickname: string;
  appearanceId: string;
}

export interface ReservePayload {
  reservation: ShotReservation | null;
}

export interface SkillPressPayload {
  skillId: SkillId | null;
}

export interface PickSkillsPayload {
  skillIds: [SkillId, SkillId];
}

export interface SkillCastPayload {
  skillId: SkillId;
  side: PlayerSide;
  startAt: number;
  seed: number;
}

export interface RoomCreatedPayload {
  code: string;
  side: PlayerSide;
}

export interface RoomJoinedPayload {
  code: string;
  side: PlayerSide;
  nickname: string;
  appearanceId: string;
  opponentNickname: string;
  opponentAppearanceId: string;
  options: MatchOptions;
}

export interface RoomErrorPayload {
  message: string;
}

export interface SnapshotPayload {
  state: MatchState;
  events: SimEvent[];
  serverTime: number;
}
