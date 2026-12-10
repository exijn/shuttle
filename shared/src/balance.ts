/**
 * 모든 밸런스 수치는 여기에 모은다. 흩어 두지 않는다. (AGENTS.md 작업 규칙)
 * 단위: 길이는 미터(m), 시간은 초(s), 속도는 m/s.
 */

export const COURT = {
  /** 네트에서 베이스라인까지 (단식) */
  halfLength: 6.7,
  /** 중앙선 기준 단식 사이드라인 */
  singlesSideline: 2.59,
  /** 네트에서 쇼트 서비스 라인까지 */
  shortServiceLine: 1.98,
  /** 네트 높이 */
  netHeight: 1.55,
} as const;

export const GRAVITY = 9.8;

export const MOVEMENT = {
  /** 캐릭터 자동 이동 최대 속도 */
  maxRunSpeed: 6.5,
  /** 가속에 걸리는 시간 */
  accelTime: 0.15,
  /** 점프 높이 */
  jumpHeight: 0.9,
  /** 점프~착지 전체 시간 */
  jumpDuration: 0.6,
  /** 점프 착지 후 경직 시간 */
  jumpRecovery: 0.35,
} as const;

/** 샷 종류별 비행 특성. flightTime은 기준 거리(코트 절반 길이)를 기준으로 한 값. */
export const SHOTS = {
  longShot: { minFlightTime: 0.9, apexHeight: 4.2, recovery: 0.15 },
  backhandLongShot: { minFlightTime: 0.85, apexHeight: 3.7, recovery: 0.18, reachPenalty: 0.85 },
  smash: { minFlightTime: 0.55, apexHeight: 1.6, recovery: 0.45 },
  jumpSmash: { minFlightTime: 0.5, apexHeight: 1.8, recovery: 0.6 },
  drop: { minFlightTime: 0.65, apexHeight: 2.6, recovery: 0.12 },
  drive: { minFlightTime: 0.45, apexHeight: 1.2, recovery: 0.2 },
  jumpLongShot: { minFlightTime: 0.85, apexHeight: 4.0, recovery: 0.5 },
  /** 샷 예약을 안 했을 때 올라가는 약한 찬스볼 */
  chanceBall: { minFlightTime: 1.1, apexHeight: 5.0, recovery: 0.1 },
} as const;

export const SERVE = {
  longHigh: { flightTime: 1.2, apexHeight: 5.5 },
  short: { flightTime: 0.55, apexHeight: 1.9 },
  /** 서비스 박스 안쪽 안전 margin (기본 조준이 폴트 나지 않도록) */
  safetyMargin: 0.35,
} as const;

export const HIT = {
  /** 캐릭터가 셔틀에 닿는 것으로 치는 판정 반경 */
  contactRadius: 1.1,
  /** 샷 예약이 잠기는, 타격까지 남은 시간 */
  reservationLockTime: 0.1,
  /** 히트스톱 길이 */
  hitstopDuration: 0.06,
  /** 닿은 것으로 칠 수 있는 최대 높이 (넉넉한 판정) */
  maxReachHeight: 2.4,
  /** 비행시간의 이 비율이 지나야 타격 판정을 시작한다 (너무 일찍 멀리서 치는 것 방지) */
  earliestContactFraction: 0.45,
} as const;

/**
 * 샷 종류별로 네트를 넘는 여유 높이(네트 높이 + 이 값). 캐주얼하게 너그럽도록 대부분 안전하게 넘기되,
 * 드라이브만 살짝 위험해서 막 쳤을 때 네트에 걸릴 수 있게 둔다.
 */
export const NET_CLEARANCE_MARGIN = {
  longShot: 0.45,
  jumpLongShot: 0.55,
  smash: 0.12,
  jumpSmash: 0.18,
  drop: 0.1,
  drive: 0.04,
  chanceBall: 0.7,
  serveLongHigh: 0.5,
  serveShort: 0.06,
} as const;

export const SHOT_RULES = {
  /** A(스매시)를 쓸 수 있는 최소 셔틀 높이. 낮으면 드라이브로 자동 변환 */
  smashMinHeight: 1.35,
} as const;

/** 코트 밖으로 캐릭터가 너무 멀리 달려나가지 않게 두는 여유 공간 */
export const MOVEMENT_BOUNDS_MARGIN = 1.6;

/** 점수 난 뒤 다음 서브 준비까지의 정지 시간 */
export const POINT_PAUSE_SECONDS = 1.3;

export const RALLY_SPEEDUP = {
  /** 이 타수를 넘으면 가속 시작 */
  startHitCount: 10,
  /** 가속 타마다 비행시간 배율에 곱하는 값 (1보다 작음 = 빨라짐) */
  perHitMultiplier: 0.97,
  /** 배율 하한 */
  minMultiplier: 0.75,
  /** 비행시간 하한 (너무 빨라져서 못 받는 상황 방지) */
  minFlightTimeFloor: 0.35,
} as const;

export const SCORING = {
  defaultTargetPoints: 7,
  defaultDeuce: false,
  availableTargetPoints: [5, 7, 11, 15, 21] as const,
  /** 목표 점수 + 이 값 = 듀스 켰을 때 강제 종료 상한 */
  deuceHardCapOffset: 9,
  setsToWin: 2,
  maxSets: 3,
} as const;

export const SKILLS = {
  pickPhaseSeconds: 10,
  usesPerSet: 1,
  /** 이 점수차 이상 지고 있으면 역전 충전 1회 추가 */
  comebackDeficit: 2,
  comebackBonusUses: 1,
  cutsceneDurationSeconds: 4.5,
  /** 황금 심판: 실점 후 이 시간(초) 안에만 사용 가능 */
  goldenJudgeWindowSeconds: 3,
  /** 미러 클래시 연출 길이 */
  mirrorClashBeatSeconds: 1.2,
} as const;

export const NETWORK = {
  tickRateHz: 60,
  snapshotRateHz: 24,
  interpolationBufferMs: 100,
  disconnectGraceSeconds: 30,
} as const;

export const GIT_SHA_FALLBACK = "dev";
