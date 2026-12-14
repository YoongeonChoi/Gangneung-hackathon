import { BALANCE } from './balance.js';
import { actionTypeSchema, statKeySchema } from './messages.js';
import type { Rng } from './rng.js';
import type {
  ActionRule,
  ActionType,
  BadEventId,
  EndingKind,
  EndingSummary,
  ErrorCode,
  EventEffect,
  GoodEventId,
  GrowthEventId,
  Mood,
  PenaltyEventId,
  Pet,
  PetColor,
  SeniorChoice,
  Stage,
  StatDelta,
  StatKey,
} from './types.js';

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function randomInt(rng: Rng, min: number, max: number): number {
  return Math.floor(rng() * (max - min + 1)) + min;
}

export function computeMood(stats: Record<StatKey, number>): Mood {
  const { hunger, happiness, cleanliness, friendship } = BALANCE.moodWeights;
  const score =
    hunger * stats.hunger +
    happiness * stats.happiness +
    cleanliness * stats.cleanliness +
    friendship * stats.friendship;

  if (score >= BALANCE.mood.happyMin) {
    return 'happy';
  }
  if (score < BALANCE.mood.annoyedBelow) {
    return 'annoyed';
  }
  return 'angry';
}

export function rollColor(rng: Rng): PetColor {
  const totalWeight = BALANCE.colorTiers.reduce((sum, item) => sum + item.weight, 0);
  let roll = rng() * totalWeight;

  for (const tierInfo of BALANCE.colorTiers) {
    roll -= tierInfo.weight;
    if (roll < 0) {
      const idx = Math.floor(rng() * tierInfo.values.length);
      const value = tierInfo.values[idx] ?? tierInfo.values[0];
      return { tier: tierInfo.tier, value };
    }
  }

  const fallback = BALANCE.colorTiers[0];
  return { tier: fallback.tier, value: fallback.values[0] };
}

export interface RollPetInput {
  id: string;
  name: string;
  hasVoice: boolean;
  now: number;
  rng: Rng;
}

export function rollPet(input: RollPetInput): Pet {
  const { id, name, hasVoice, now, rng } = input;
  const { initialStats, statRange } = BALANCE;

  const stats: Record<StatKey, number> = {
    hunger: clamp(
      randomInt(rng, initialStats.hunger[0], initialStats.hunger[1]),
      statRange.min,
      statRange.max,
    ),
    happiness: clamp(
      randomInt(rng, initialStats.happiness[0], initialStats.happiness[1]),
      statRange.min,
      statRange.max,
    ),
    cleanliness: clamp(
      randomInt(rng, initialStats.cleanliness[0], initialStats.cleanliness[1]),
      statRange.min,
      statRange.max,
    ),
    friendship: clamp(
      randomInt(rng, initialStats.friendship[0], initialStats.friendship[1]),
      statRange.min,
      statRange.max,
    ),
  };

  return {
    id,
    name: name.trim(),
    createdAt: now,
    color: rollColor(rng),
    stats,
    stamina: initialStats.stamina,
    mood: computeMood(stats),
    annoyedStreak: 0,
    brokenSettlements: 0,
    day: 1,
    slot: 'morning',
    stage: 'infant',
    status: 'alive',
    skipNextSlot: false,
    settlementPending: false,
    seniorPromptPending: false,
    hasVoice,
  };
}

// ── 엔딩: 떠남·노년기 선택·방생 (GAME_RULES 5·6·7·8장) ──

/**
 * 정산 3단계의 "broken 경과" 처리. 이번 정산 전에 이미 broken이던 펫만 센다.
 * broken에 들어간 정산은 세지 않으므로, 기분·annoyedStreak 판정보다 먼저 부른다.
 * 기준 횟수에 닿으면 status = 'left'.
 */
export function advanceBrokenSettlement(pet: Pet): Pet {
  if (pet.status !== 'alive' || pet.mood !== 'broken') return pet;

  const brokenSettlements = pet.brokenSettlements + 1;
  if (brokenSettlements < BALANCE.mood.leaveAfterBrokenSettlements) {
    return { ...pet, brokenSettlements };
  }
  return { ...pet, brokenSettlements, status: 'left', seniorPromptPending: false };
}

/** endedDay(방금 정산을 마친 날)가 노년기 N×주기째 날인가 */
export function isSeniorPromptDue(endedDay: number): boolean {
  const seniorDays = endedDay - BALANCE.stages.matureUntil;
  return seniorDays > 0 && seniorDays % BALANCE.seniorPromptEvery === 0;
}

/**
 * 정산 5단계. 4단계(day += 1) 뒤에 부르며, 방금 끝난 날(day - 1)을 기준으로 판정한다.
 * 선택 시점이면 seniorPromptPending을 켠다. 서버는 이 값이 새로 켜졌을 때 seniorPrompt를 보낸다.
 */
export function markSeniorPromptIfDue(pet: Pet): Pet {
  if (pet.status !== 'alive' || pet.seniorPromptPending) return pet;
  if (!isSeniorPromptDue(pet.day - 1)) return pet;
  return { ...pet, seniorPromptPending: true };
}

export type SeniorChoiceResult =
  | { ok: true; pet: Pet; ending: EndingKind | null }
  | { ok: false; reason: 'notActive' | 'notPending' };

/** 노년기 선택 적용. release → 방생 엔딩, continue → 다음 주기에 다시 묻는다 */
export function applySeniorChoice(pet: Pet, choice: SeniorChoice): SeniorChoiceResult {
  if (pet.status !== 'alive') return { ok: false, reason: 'notActive' };
  if (!pet.seniorPromptPending) return { ok: false, reason: 'notPending' };

  if (choice === 'release') {
    return {
      ok: true,
      pet: { ...pet, seniorPromptPending: false, status: 'released' },
      ending: 'released',
    };
  }
  return { ok: true, pet: { ...pet, seniorPromptPending: false }, ending: null };
}

export type ActBlocker = Extract<
  ErrorCode,
  'PET_NOT_ACTIVE' | 'SETTLEMENT_PENDING' | 'SENIOR_CHOICE_PENDING'
>;

/** 행동 검증 1단계: 펫 상태 때문에 act를 받을 수 없으면 오류 코드, 받을 수 있으면 null */
export function getActBlocker(pet: Pet): ActBlocker | null {
  if (pet.status !== 'alive') return 'PET_NOT_ACTIVE';
  if (pet.settlementPending) return 'SETTLEMENT_PENDING';
  if (pet.seniorPromptPending) return 'SENIOR_CHOICE_PENDING';
  return null;
}

export function getEndingKind(pet: Pet): EndingKind | null {
  return pet.status === 'released' || pet.status === 'left' ? pet.status : null;
}

/** 횟수가 가장 많은 행동. 동률이면 행동 목록 순서가 앞선 것, 모두 0이면 null */
export function pickTopAction(counts: Partial<Record<ActionType, number>>): ActionType | null {
  let top: ActionType | null = null;
  let topCount = 0;
  for (const action of actionTypeSchema.options) {
    const count = counts[action] ?? 0;
    if (count > topCount) {
      top = action;
      topCount = count;
    }
  }
  return top;
}

/**
 * 엔딩 요약. 엔딩은 항상 정산 직후(오전)에 일어나므로 함께한 일수 = day - 1.
 * actionCounts는 거부되지 않은 행동만 센 값이다.
 */
export function buildEndingSummary(
  pet: Pet,
  actionCounts: Partial<Record<ActionType, number>>,
): EndingSummary {
  return {
    days: Math.max(0, pet.day - 1),
    friendship: pet.stats.friendship,
    topAction: pickTopAction(actionCounts),
  };
}

// ── 행동과 하루 정산 (GAME_RULES 4·5·6·7장) ──
//
// 난수는 항상 아래 순서로만 쓴다. 서버와 테스트가 같은 시드로 같은 결과를 얻기 위한 약속이다.
//   applyAction: 거부 추첨 1회 → (씻기기) 행복 증가량 1회 → (짜증이면) 불이익 발생 1회 → (발생하면) 이벤트 고르기 1회
//   settleDay:   (발달기·성숙기) 성장 이벤트 발생 1회 → (발생하면) 좋음/나쁨 1회 → 이벤트 고르기 1회
// skipNextSlot 자동 소모와 검증 오류는 난수를 쓰지 않는다.

const STAT_KEYS = statKeySchema.options;
const PENALTY_IDS = Object.keys(BALANCE.penaltyEvents) as PenaltyEventId[];
const GOOD_IDS = Object.keys(BALANCE.growthEvents.good) as GoodEventId[];
const BAD_IDS = Object.keys(BALANCE.growthEvents.bad) as BadEventId[];

function clampStat(value: number): number {
  return clamp(value, BALANCE.statRange.min, BALANCE.statRange.max);
}

function pickUniform<T>(rng: Rng, items: readonly T[]): T {
  const picked = items[Math.floor(rng() * items.length)] ?? items[0];
  if (picked === undefined) throw new Error('빈 목록에서 고를 수 없습니다');
  return picked;
}

/** day가 속한 성장 단계 (GAME_RULES 7장) */
export function stageForDay(day: number): Stage {
  const { infantUntil, growingUntil, matureUntil } = BALANCE.stages;
  if (day <= infantUntil) return 'infant';
  if (day <= growingUntil) return 'growing';
  if (day <= matureUntil) return 'mature';
  return 'senior';
}

/** 이벤트 효과를 더한다. 스탯·체력은 0~100으로 자르고, skipNextSlot이면 다음 일과를 막는다 */
export function applyEventEffect(pet: Pet, effect: EventEffect): Pet {
  const stats = { ...pet.stats };
  for (const key of STAT_KEYS) {
    const amount = effect[key];
    if (amount !== undefined) stats[key] = clampStat(stats[key] + amount);
  }
  return {
    ...pet,
    stats,
    stamina: effect.stamina === undefined ? pet.stamina : clampStat(pet.stamina + effect.stamina),
    skipNextSlot: effect.skipNextSlot ? true : pet.skipNextSlot,
  };
}

/** 두 펫의 스탯·체력 차이. 0인 항목은 뺀다 */
function diffStats(before: Pet, after: Pet): StatDelta {
  const deltas: StatDelta = {};
  if (after.stamina !== before.stamina) deltas.stamina = after.stamina - before.stamina;
  for (const key of STAT_KEYS) {
    const d = after.stats[key] - before.stats[key];
    if (d !== 0) deltas[key] = d;
  }
  return deltas;
}

/** 일과 하나를 마친다. 오전이면 오후로, 오후면 slot을 그대로 두고 정산이 필요하다고 알린다 */
function finishSlot(pet: Pet): { pet: Pet; needsSettlement: boolean } {
  if (pet.slot === 'morning') return { pet: { ...pet, slot: 'afternoon' }, needsSettlement: false };
  return { pet, needsSettlement: true };
}

export type ActErrorCode = ActBlocker | Extract<ErrorCode, 'WRONG_SLOT' | 'NOT_ENOUGH_STAMINA'>;

export interface ActionApplied {
  ok: true;
  /** 행동을 반영한 펫. needsSettlement면 오후 그대로이고 settleDay에 넘긴다 */
  pet: Pet;
  /** 행동이 일어나지 않음 (기분 거부 또는 skipped) */
  refused: boolean;
  /** 우리 탈출 소동으로 이번 일과를 자동으로 쉼 */
  skipped: boolean;
  /** clamp 뒤 실제 변화량 (불이익 이벤트 포함) */
  deltas: StatDelta;
  penaltyEvent?: PenaltyEventId;
  /** 오후 일과였으면 true: 이어서 settleDay를 부른다 */
  needsSettlement: boolean;
}

export type ApplyActionResult = ActionApplied | { ok: false; code: ActErrorCode };

/**
 * 행동 하나를 검증하고 적용한다 (GAME_RULES 4장 검증 순서).
 * 오류면 펫을 바꾸지 않고 코드만 돌려준다. 일과를 쓴 경우(거부·자동 소모 포함)는 ok.
 */
export function applyAction(pet: Pet, action: ActionType, rng: Rng): ApplyActionResult {
  // 1. 펫 상태
  const blocker = getActBlocker(pet);
  if (blocker) return { ok: false, code: blocker };

  // 2. 우리 탈출 소동 뒤의 일과는 자동 소모
  if (pet.skipNextSlot) {
    const finished = finishSlot({ ...pet, skipNextSlot: false });
    return { ok: true, refused: true, skipped: true, deltas: {}, ...finished };
  }

  const rule: ActionRule = BALANCE.actions[action];
  // 3. 시간 조건
  if (!rule.slots.includes(pet.slot)) return { ok: false, code: 'WRONG_SLOT' };
  // 4. 체력 (회복 행동은 비용 0)
  if (pet.stamina < Math.max(0, -rule.stamina)) return { ok: false, code: 'NOT_ENOUGH_STAMINA' };

  // 5. 거부 추첨
  if (rng() < BALANCE.mood.refuseChance[pet.mood]) {
    return { ok: true, refused: true, skipped: false, deltas: {}, ...finishSlot(pet) };
  }

  // 6. 효과 적용 → 기분 재계산 → 짜증이면 불이익 이벤트
  const stats = { ...pet.stats };
  for (const key of STAT_KEYS) {
    const amount = rule.delta[key];
    if (amount !== undefined) stats[key] = clampStat(stats[key] + amount);
  }
  if (rule.setCleanliness !== undefined) stats.cleanliness = clampStat(rule.setCleanliness);
  if (rule.happinessRandom) {
    const [min, max] = rule.happinessRandom;
    stats.happiness = clampStat(stats.happiness + randomInt(rng, min, max));
  }

  let next: Pet = { ...pet, stats, stamina: clampStat(pet.stamina + rule.stamina) };
  next = { ...next, mood: pet.mood === 'broken' ? 'broken' : computeMood(next.stats) };

  let penaltyEvent: PenaltyEventId | undefined;
  if (next.mood === 'annoyed' && rng() < BALANCE.mood.annoyedPenaltyChance) {
    penaltyEvent = pickUniform(rng, PENALTY_IDS);
    next = applyEventEffect(next, BALANCE.penaltyEvents[penaltyEvent]);
    next = { ...next, mood: computeMood(next.stats) };
  }

  // 7. 일과 마치기
  const finished = finishSlot(next);
  return {
    ok: true,
    refused: false,
    skipped: false,
    deltas: diffStats(pet, next),
    ...(penaltyEvent ? { penaltyEvent } : {}),
    ...finished,
  };
}

export interface DaySettlement {
  /** 정산을 마친 날 (after.day - 1) */
  day: number;
  before: Pet;
  after: Pet;
  events: GrowthEventId[];
  moodChanged: boolean;
  stageChanged?: Stage;
}

function rollGrowthEvent(rng: Rng): { id: GrowthEventId; effect: EventEffect } | null {
  if (rng() >= BALANCE.growthEventChance) return null;
  if (rng() < BALANCE.growthEventGoodChance) {
    const id = pickUniform(rng, GOOD_IDS);
    return { id, effect: BALANCE.growthEvents.good[id] };
  }
  const id = pickUniform(rng, BAD_IDS);
  return { id, effect: BALANCE.growthEvents.bad[id] };
}

/**
 * 오후 일과 뒤 하루 정산 (GAME_RULES 6장 1~6단계).
 * 7단계(daily_log 저장과 메시지 전송)는 서버가 한다. 결과 펫은 정산 확인 대기(settlementPending) 상태다.
 */
export function settleDay(pet: Pet, rng: Rng): DaySettlement {
  // 1. 하루 감소
  const stats = { ...pet.stats };
  for (const key of STAT_KEYS) stats[key] = clampStat(stats[key] - BALANCE.dailyDecay[key]);
  let next: Pet = { ...pet, stats };

  // 2. 성장 이벤트 (발달기·성숙기)
  const events: GrowthEventId[] = [];
  if (pet.stage === 'growing' || pet.stage === 'mature') {
    const event = rollGrowthEvent(rng);
    if (event) {
      next = applyEventEffect(next, event.effect);
      events.push(event.id);
    }
  }

  // 3. 멘헤라 경과 또는 기분·연속 짜증·멘헤라 판정
  if (next.mood === 'broken') {
    next = advanceBrokenSettlement(next);
  } else {
    const mood = computeMood(next.stats);
    const annoyedStreak = mood === 'annoyed' ? next.annoyedStreak + 1 : 0;
    const broken = annoyedStreak >= BALANCE.mood.brokenAfterAnnoyedSettlements;
    next = { ...next, mood: broken ? 'broken' : mood, annoyedStreak };
  }

  // 4. 다음 날, 성장 단계
  const day = next.day + 1;
  next = { ...next, day, stage: stageForDay(day) };

  // 5. 노년기 선택 시점
  next = markSeniorPromptIfDue(next);

  // 6. 오전으로, 정산 확인 대기
  next = { ...next, slot: 'morning', settlementPending: true };

  return {
    day: pet.day,
    before: pet,
    after: next,
    events,
    moodChanged: pet.mood !== next.mood,
    ...(next.stage !== pet.stage ? { stageChanged: next.stage } : {}),
  };
}
