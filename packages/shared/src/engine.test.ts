import { describe, expect, it } from 'vitest';
import {
  BALANCE,
  computeMood,
  createPetFieldsSchema,
  mulberry32,
  rollColor,
  rollPet,
} from './index.js';

describe('rollPet & rollColor', () => {
  it('초기 스탯이 GAME_RULES 범위 내에 생성된다', () => {
    const rng = mulberry32(42);
    for (let i = 0; i < 100; i += 1) {
      const pet = rollPet({
        id: `pet-${i}`,
        name: '  멍뭉이  ',
        hasVoice: i % 2 === 0,
        now: 1700000000000,
        rng,
      });

      expect(pet.name).toBe('멍뭉이');
      expect(pet.stats.hunger).toBeGreaterThanOrEqual(BALANCE.initialStats.hunger[0]);
      expect(pet.stats.hunger).toBeLessThanOrEqual(BALANCE.initialStats.hunger[1]);
      expect(pet.stats.happiness).toBeGreaterThanOrEqual(BALANCE.initialStats.happiness[0]);
      expect(pet.stats.happiness).toBeLessThanOrEqual(BALANCE.initialStats.happiness[1]);
      expect(pet.stats.cleanliness).toBeGreaterThanOrEqual(BALANCE.initialStats.cleanliness[0]);
      expect(pet.stats.cleanliness).toBeLessThanOrEqual(BALANCE.initialStats.cleanliness[1]);
      expect(pet.stats.friendship).toBeGreaterThanOrEqual(BALANCE.initialStats.friendship[0]);
      expect(pet.stats.friendship).toBeLessThanOrEqual(BALANCE.initialStats.friendship[1]);
      expect(pet.stamina).toBe(BALANCE.initialStats.stamina);
      expect(pet.day).toBe(1);
      expect(pet.slot).toBe('morning');
      expect(pet.stage).toBe('infant');
      expect(pet.status).toBe('alive');
    }
  });

  it('색상 등급 확률이 70/22/7/1 분포에 근사한다 (10,000회)', () => {
    const rng = mulberry32(12345);
    const counts = { common: 0, uncommon: 0, rare: 0, legendary: 0 };
    const trials = 10000;

    for (let i = 0; i < trials; i += 1) {
      const color = rollColor(rng);
      counts[color.tier] += 1;
    }

    expect(counts.common / trials).toBeCloseTo(0.7, 1);
    expect(counts.uncommon / trials).toBeCloseTo(0.22, 1);
    expect(counts.rare / trials).toBeCloseTo(0.07, 1);
    expect(counts.legendary / trials).toBeCloseTo(0.01, 1);
  });
});

describe('computeMood', () => {
  it('가중치 점수에 따라 happy / angry / annoyed를 반환한다', () => {
    expect(computeMood({ hunger: 80, happiness: 80, cleanliness: 80, friendship: 80 })).toBe(
      'happy',
    );
    expect(computeMood({ hunger: 50, happiness: 50, cleanliness: 50, friendship: 50 })).toBe(
      'angry',
    );
    expect(computeMood({ hunger: 20, happiness: 20, cleanliness: 20, friendship: 20 })).toBe(
      'annoyed',
    );
  });
});

describe('createPetFieldsSchema', () => {
  it('이름 앞뒤 공백을 제거하고 1~10자 및 consent=true를 검증한다', () => {
    const ok = createPetFieldsSchema.safeParse({ name: '  초코  ', consent: 'true' });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.name).toBe('초코');
    }

    expect(createPetFieldsSchema.safeParse({ name: '   ', consent: 'true' }).success).toBe(false);
    expect(
      createPetFieldsSchema.safeParse({ name: '12345678901', consent: 'true' }).success,
    ).toBe(false);
    expect(createPetFieldsSchema.safeParse({ name: '초코', consent: 'false' }).success).toBe(false);
  });
});
