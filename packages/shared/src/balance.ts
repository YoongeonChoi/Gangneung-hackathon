import type {
  ActionRule,
  ActionType,
  BadEventId,
  ColorTier,
  EventEffect,
  GoodEventId,
  Mood,
  PenaltyEventId,
  StatKey,
} from './types.js';

const BOTH_SLOTS = ['morning', 'afternoon'] as const;

/** 행동 규칙 (GAME_RULES 4장). 키 순서가 화면 버튼 순서다 */
const ACTIONS = {
  feed: { slots: BOTH_SLOTS, stamina: -5, delta: { hunger: 30, friendship: 3 } },
  snack: { slots: BOTH_SLOTS, stamina: -5, delta: { happiness: 15, friendship: 5 } },
  play: { slots: BOTH_SLOTS, stamina: -20, delta: { friendship: 8 } },
  wash: {
    slots: BOTH_SLOTS,
    stamina: -35,
    delta: { friendship: -5 },
    setCleanliness: 100,
    happinessRandom: [0, 10],
  },
  sleep: { slots: ['morning'], stamina: 60, delta: {} },
  // TODO(A): GAME_RULES 10장 "결정 필요" — 혼자두기 체력 비용 (임시 0)
  alone: { slots: BOTH_SLOTS, stamina: 0, delta: { happiness: 25 } },
} as const satisfies Record<ActionType, ActionRule>;

/** 짜증 불이익 이벤트 (GAME_RULES 5.1). 균등 추첨, 키 순서가 추첨 순서다 */
const PENALTY_EVENTS = {
  spillBowl: { hunger: -15 },
  mudRoll: { cleanliness: -25 },
  chewFurniture: { happiness: -10, friendship: -5 },
  cryAllNight: { stamina: -20 },
  escapePen: { skipNextSlot: true },
} as const satisfies Record<PenaltyEventId, EventEffect>;

/** 발달기·성숙기 좋은 이벤트 (GAME_RULES 7.1) */
const GOOD_EVENTS = {
  contestWin: { happiness: 30, friendship: 10 },
  snackStash: { hunger: 40 },
  sunNap: { stamina: 40 },
  lapSleep: { friendship: 15 },
} as const satisfies Record<GoodEventId, EventEffect>;

/** 발달기·성숙기 나쁜 이벤트 (GAME_RULES 7.1) */
const BAD_EVENTS = {
  cold: { stamina: -40 },
  shedding: { cleanliness: -40 },
  catFight: { happiness: -30 },
  lost: { friendship: -15, hunger: -20 },
} as const satisfies Record<BadEventId, EventEffect>;

export const BALANCE = {
  petName: {
    minLength: 1,
    maxLength: 10,
  },
  upload: {
    rawImageMaxBytes: 10 * 1024 * 1024, // 10MB
    rawImageAllowedMimes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
    ] as const,
    faceOutputSize: 256,
    faceQualityStart: 0.9,
    faceQualityMin: 0.4,
    faceQualityStep: 0.1,
    faceCropPaddingRatio: 0.25,
    faceMaxBytes: 200 * 1024, // 200KB
    faceAllowedMimes: ['image/webp', 'image/jpeg'] as const,
    voiceMaxBytes: 1024 * 1024, // 1MB
    voiceMaxDurationSec: 5,
    voiceAllowedMimes: [
      'audio/mpeg',
      'audio/mp3',
      'audio/mp4',
      'audio/m4a',
      'audio/x-m4a',
      'audio/wav',
      'audio/wave',
      'audio/x-wav',
      'audio/ogg',
      'audio/webm',
    ] as const,
    requestMaxBytes: 1.5 * 1024 * 1024, // 1.5MB
  },
  initialStats: {
    hunger: [50, 80] as const,
    happiness: [50, 80] as const,
    cleanliness: [50, 80] as const,
    friendship: [10, 40] as const,
    stamina: 100,
  },
  colorTiers: [
    // 크림, 회갈색, 연분홍, 하늘색
    {
      tier: 'common' as ColorTier,
      weight: 70,
      values: ['#F5E6CC', '#C9B8A6', '#FFD3DC', '#BFE3FF'],
    },
    // 민트, 라벤더, 살구
    { tier: 'uncommon' as ColorTier, weight: 22, values: ['#BDEBD0', '#D6C8F5', '#FFCBA8'] },
    // 먹색, 알비노 흰색
    { tier: 'rare' as ColorTier, weight: 7, values: ['#5A4F4A', '#FFFFFF'] },
    { tier: 'legendary' as ColorTier, weight: 1, values: ['rainbow', 'gold'] },
  ] as const,
  moodWeights: {
    hunger: 0.35,
    happiness: 0.3,
    cleanliness: 0.2,
    friendship: 0.15,
  },
  /** 정산 1단계 하루 감소량 (GAME_RULES 3장). 체력은 줄지 않는다 */
  dailyDecay: {
    hunger: 20,
    happiness: 8,
    cleanliness: 8,
    friendship: 0,
  } satisfies Record<StatKey, number>,
  actions: ACTIONS,
  mood: {
    happyMin: 60,
    annoyedBelow: 40,
    /** 기분별 행동 거부 확률 (GAME_RULES 5장) */
    refuseChance: { happy: 0, angry: 0.25, annoyed: 0.5, broken: 1 } satisfies Record<Mood, number>,
    /** 짜증일 때 받아들인 일과마다 불이익 이벤트가 일어날 확률 */
    annoyedPenaltyChance: 0.3,
    /** 정산 때 짜증이 이 횟수만큼 이어지면 멘헤라 */
    brokenAfterAnnoyedSettlements: 3,
    // TODO(A): GAME_RULES 10장 "결정 필요" — 멘헤라 후 떠날 때까지 정산 수 (임시 3회)
    leaveAfterBrokenSettlements: 3,
  },
  penaltyEvents: PENALTY_EVENTS,
  /** 발달기·성숙기 정산마다 성장 이벤트가 일어날 확률 */
  growthEventChance: 0.15,
  /** 성장 이벤트가 일어났을 때 좋은 이벤트일 확률 (나머지는 나쁜 이벤트) */
  growthEventGoodChance: 0.5,
  growthEvents: {
    good: GOOD_EVENTS,
    bad: BAD_EVENTS,
  },
  stages: {
    infantUntil: 20,
    growingUntil: 60,
    matureUntil: 90,
  },
  // TODO(A): GAME_RULES 10장 "결정 필요" — 노년기 선택지 주기 (임시 20일)
  seniorPromptEvery: 20,
  statRange: {
    min: 0,
    max: 100,
  },
  /** 디버그 메뉴 (서버 DEBUG=true에서만) */
  debug: {
    maxSkipDays: 200,
  },
} as const;
