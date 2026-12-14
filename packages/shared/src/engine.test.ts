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

  it('색상 등급 확률이 70/22/7/1 분포에 ±0.5%p 이내로 수렴한다 (50,000회)', () => {
    const rng = mulberry32(12345);
    const counts = { common: 0, uncommon: 0, rare: 0, legendary: 0 };
    const trials = 50000;

    for (let i = 0; i < trials; i += 1) {
      const color = rollColor(rng);
      counts[color.tier] += 1;
    }

    expect(Math.abs(counts.common / trials - 0.7)).toBeLessThan(0.005);
    expect(Math.abs(counts.uncommon / trials - 0.22)).toBeLessThan(0.005);
    expect(Math.abs(counts.rare / trials - 0.07)).toBeLessThan(0.005);
    expect(Math.abs(counts.legendary / trials - 0.01)).toBeLessThan(0.005);
  });
});

describe('computeMood', () => {
  it('경계값(60, 40, 39.99)에서 정확한 기분을 반환한다', () => {
    expect(computeMood({ hunger: 60, happiness: 60, cleanliness: 60, friendship: 60 })).toBe(
      'happy',
    );
    expect(computeMood({ hunger: 40, happiness: 40, cleanliness: 40, friendship: 40 })).toBe(
      'angry',
    );
    // 0.35*39.99 + 0.30*39.99 + 0.20*39.99 + 0.15*39.99 = 39.99 < 40
    expect(
      computeMood({ hunger: 39.99, happiness: 39.99, cleanliness: 39.99, friendship: 39.99 }),
    ).toBe('annoyed');
  });
});

describe('createPetFieldsSchema', () => {
  it('이름 앞뒤 공백을 제거하고 누락/길이/consent=true를 검증한다', () => {
    const ok = createPetFieldsSchema.safeParse({ name: '  초코  ', consent: 'true' });
    expect(ok.success).toBe(true);
    if (ok.success) {
      expect(ok.data.name).toBe('초코');
    }

    const missing = createPetFieldsSchema.safeParse({ name: null, consent: 'true' });
    expect(missing.success).toBe(false);
    if (!missing.success) {
      expect(missing.error.issues[0]?.message).toBe('이름은 문자열이어야 합니다.');
    }

    expect(createPetFieldsSchema.safeParse({ name: '   ', consent: 'true' }).success).toBe(false);
    expect(
      createPetFieldsSchema.safeParse({ name: '12345678901', consent: 'true' }).success,
    ).toBe(false);
    expect(createPetFieldsSchema.safeParse({ name: '초코', consent: 'false' }).success).toBe(false);
  });
});
