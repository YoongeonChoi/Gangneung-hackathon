import { BALANCE } from './balance.js';
import type { Rng } from './rng.js';
import type { Mood, Pet, PetColor, StatKey } from './types.js';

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
