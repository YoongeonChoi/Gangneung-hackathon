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

// ── WebSocket 메시지 (zod 스키마는 messages.ts) ──

export interface SeniorChoiceMessage {
  type: 'seniorChoice';
  choice: SeniorChoice;
}

export interface StateMessage {
  type: 'state';
  pet: Pet;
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
