export type StatKey = 'hunger' | 'happiness' | 'cleanliness' | 'friendship';
export type Mood = 'happy' | 'angry' | 'annoyed' | 'broken';
export type Stage = 'infant' | 'growing' | 'mature' | 'senior';
export type Slot = 'morning' | 'afternoon';
export type ActionType = 'feed' | 'snack' | 'play' | 'wash' | 'sleep' | 'alone';
export type ColorTier = 'common' | 'uncommon' | 'rare' | 'legendary';
export type PetStatus = 'alive' | 'breaking' | 'released' | 'left';
export type SeniorChoice = 'release' | 'continue';
export type EndingKind = Extract<PetStatus, 'released' | 'left'>;

/** 짜증 불이익 이벤트 (GAME_RULES 5.1) */
export type PenaltyEventId =
  'spillBowl' | 'mudRoll' | 'chewFurniture' | 'cryAllNight' | 'escapePen';
/** 발달기·성숙기 좋은 이벤트 (GAME_RULES 7.1) */
export type GoodEventId = 'contestWin' | 'snackStash' | 'sunNap' | 'lapSleep';
/** 발달기·성숙기 나쁜 이벤트 (GAME_RULES 7.1) */
export type BadEventId = 'cold' | 'shedding' | 'catFight' | 'lost';
export type GrowthEventId = GoodEventId | BadEventId;
export type EventId = PenaltyEventId | GrowthEventId;

/** 스탯·체력 변화량. 화면 표시와 actionResult.deltas에 쓴다 */
export type StatDelta = Partial<Record<StatKey | 'stamina', number>>;

/** 이벤트 한 개의 효과. skipNextSlot은 다음 일과 1회 사용 불가 */
export interface EventEffect extends StatDelta {
  skipNextSlot?: boolean;
}

/** balance.ts의 행동 한 개 규칙 (GAME_RULES 4장) */
export interface ActionRule {
  /** 할 수 있는 일과 */
  slots: readonly Slot[];
  /** 체력 변화. 음수는 비용(부족하면 NOT_ENOUGH_STAMINA), 양수는 회복 */
  stamina: number;
  /** 스탯 증감 */
  delta: Partial<Record<StatKey, number>>;
  /** 청결도를 이 값으로 맞춘다 (씻기기) */
  setCleanliness?: number;
  /** 행복도를 [최소, 최대] 균등 정수만큼 올린다 (씻기기) */
  happinessRandom?: readonly [number, number];
}

export interface PetColor {
  tier: ColorTier;
  value: string;
}

export interface Pet {
  id: string;
  name: string;
  createdAt: number;
  color: PetColor;
  stats: Record<StatKey, number>;
  stamina: number;
  mood: Mood;
  annoyedStreak: number;
  brokenSettlements: number;
  day: number;
  slot: Slot;
  stage: Stage;
  status: PetStatus;
  skipNextSlot: boolean;
  settlementPending: boolean;
  /** 노년기 선택지를 보냈고 아직 답을 받지 못함. 재접속 시 모달을 다시 띄우는 기준 */
  seniorPromptPending: boolean;
  hasVoice: boolean;
}

export type ErrorCode =
  | 'BAD_MESSAGE'
  | 'UNAUTHORIZED'
  | 'PET_NOT_FOUND'
  | 'WRONG_SLOT'
  | 'NOT_ENOUGH_STAMINA'
  | 'PET_NOT_ACTIVE'
  | 'SETTLEMENT_PENDING'
  | 'SENIOR_CHOICE_PENDING'
  | 'INTERNAL';

export interface EndingSummary {
  /** 함께한 일수 = 정산을 마친 날 수 */
  days: number;
  /** 엔딩 시점 우정도 */
  friendship: number;
  /** 거부되지 않은 행동 중 가장 많이 한 것. 한 번도 없으면 null */
  topAction: ActionType | null;
}

/** localStorage['go:audio']에 저장하는 소리 설정. 음량은 0~1 */
export interface AudioSettings {
  muted: boolean;
  master: number;
  bgm: number;
  sfx: number;
}

/** localStorage['go:pet']에 저장하는 접근 정보 */
export interface PetCredentials {
  petId: string;
  token: string;
}

// ── WebSocket 메시지 (zod 스키마는 messages.ts, 규약은 ARCHITECTURE 5장) ──

// 클라이언트 → 서버

export interface HelloMessage {
  type: 'hello';
  token: string;
}

export interface ActMessage {
  type: 'act';
  action: ActionType;
  /** UUID. 같은 값으로 다시 보내면 서버는 저장된 결과를 그대로 다시 보낸다 */
  requestId: string;
}

export interface AckSettlementMessage {
  type: 'ackSettlement';
  /** 확인한 정산의 day (settlement.day) */
  day: number;
}

export interface SeniorChoiceMessage {
  type: 'seniorChoice';
  choice: SeniorChoice;
}

/** 디버그 명령. 서버 DEBUG=true에서만 처리한다 */
export type DebugCommand =
  | { cmd: 'skipDays'; arg: number }
  | { cmd: 'setMood'; arg: Mood }
  | { cmd: 'forceEvent'; arg: EventId };

export type DebugMessage = { type: 'debug' } & DebugCommand;

export type ClientMessage =
  HelloMessage | ActMessage | AckSettlementMessage | SeniorChoiceMessage | DebugMessage;

// 서버 → 클라이언트

export interface StateMessage {
  type: 'state';
  pet: Pet;
}

export interface ActionResultMessage {
  type: 'actionResult';
  requestId: string;
  action: ActionType;
  /** 행동이 일어나지 않았으면 true (기분 거부 또는 skipped) */
  refused: boolean;
  /** 우리 탈출 소동(escapePen) 때문에 이번 일과를 자동으로 쉬었으면 true. 이때 refused도 true */
  skipped?: boolean;
  /** 행동 전과 비교한 실제 변화량 (clamp 반영, 0은 뺀다) */
  deltas: StatDelta;
  /** 짜증 불이익 이벤트가 일어났으면 그 id */
  penaltyEvent?: PenaltyEventId;
  /** 행동을 반영한 펫. 오후 행동이면 정산 전 모습이고, 정산 결과는 뒤따르는 settlement.after */
  pet: Pet;
}

export interface SettlementMessage {
  type: 'settlement';
  /** 정산을 마친 날 (after.day - 1) */
  day: number;
  before: Pet;
  after: Pet;
  /** 이번 정산의 성장 이벤트 (0~1개) */
  events: GrowthEventId[];
  moodChanged: boolean;
  /** 이번 정산에서 바뀐 성장 단계 */
  stageChanged?: Stage;
}

export interface SeniorPromptMessage {
  type: 'seniorPrompt';
}

export interface EndingMessage {
  type: 'ending';
  kind: EndingKind;
  summary: EndingSummary;
}

export interface ErrorMessage {
  type: 'error';
  code: ErrorCode;
  message: string;
  requestId?: string;
}

export type ServerMessage =
  | StateMessage
  | ActionResultMessage
  | SettlementMessage
  | SeniorPromptMessage
  | EndingMessage
  | ErrorMessage;
