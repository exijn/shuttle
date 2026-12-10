export type PlayerSide = "home" | "away";

export interface Vec2 {
  x: number;
  z: number;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type ShotType =
  | "longShot"
  | "smash"
  | "drop"
  | "drive"
  | "jumpSmash"
  | "jumpLongShot"
  | "chanceBall"
  | "serveLongHigh"
  | "serveShort";

export type SkillCategory = "power" | "ruleBreak" | "disrupt" | "defense";

export type SkillId =
  | "dragonDescent" // 龍神降臨 용신강림
  | "greatWall" // 萬里長城 만리장성
  | "timeStop" // 時空停止 시공정지
  | "taiChiMaster"; // 太極 태극권 고수

export interface AppearancePreset {
  id: string;
  label: string;
  skinColor: string;
  hairColor: string;
  outfitColor: string;
  hatColor: string;
}

export interface MatchOptions {
  targetPoints: 5 | 7 | 11 | 15 | 21;
  deuce: boolean;
}

export interface ShotReservation {
  shotType: RequestedShotKey;
  /** -1..1, 좌우 코스 조준 */
  lateral: number;
  /** -1..1, 깊이 조준 (롱샷/서브에서 더 깊게/짧게) */
  depth: number;
  jump: boolean;
}

export interface PlayerInputIntent {
  side: PlayerSide;
  reservation: ShotReservation | null;
  skillPress: SkillId | null;
  tick: number;
}

export type RallyEndReason = "landedOut" | "netFault" | "serveFault" | "unreturned" | "skillPoint";

export type PlayerAnim =
  | "idle"
  | "run"
  | "forehand"
  | "backhand"
  | "smash"
  | "jumpSmash"
  | "drop"
  | "drive"
  | "serve"
  | "land"
  | "stun"
  | "panic";

export type RequestedShotKey = "longShot" | "smash" | "drop" | "drive" | "serveLongHigh" | "serveShort";

export interface RallyEndEvent {
  winner: PlayerSide;
  reason: RallyEndReason;
}
