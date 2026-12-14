import { BALANCE } from './balance.js';
import { actionTypeSchema } from './messages.js';
import type { Rng } from './rng.js';
import type {
  ActionType,
  EndingKind,
  EndingSummary,
  ErrorCode,
  Mood,
  Pet,
  PetColor,
  SeniorChoice,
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
    hunger: clamp(randomInt(rng, initialStats.hunger[0], initialStats.hunger[1]), statRange.min, statRange.max),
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
