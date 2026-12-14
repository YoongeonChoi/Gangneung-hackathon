import { describe, expect, it } from 'vitest';
import {
  BALANCE,
  applyAction,
  applyEventEffect,
  computeMood,
  mulberry32,
  penaltyEventIdSchema,
  settleDay,
  stageForDay,
  type ActionType,
  type Pet,
  type Rng,
} from './index.js';

function makePet(overrides: Partial<Pet> = {}): Pet {
  return {
    id: '6f1c2b1e-8a4d-4c1e-9f7a-2d3b4c5d6e7f',
    name: '테스트',
    createdAt: 0,
    color: { tier: 'common', value: '#F5E6CC' },
    stats: { hunger: 50, happiness: 50, cleanliness: 50, friendship: 50 },
    stamina: 100,
    mood: 'angry',
    annoyedStreak: 0,
    brokenSettlements: 0,
    day: 1,
    slot: 'morning',
    stage: 'infant',
    status: 'alive',
    skipNextSlot: false,
    settlementPending: false,
    seniorPromptPending: false,
    hasVoice: false,
    ...overrides,
  };
}

/** 정해진 값을 순서대로 돌려주는 난수. 다 쓰고 더 부르면 실패한다 (소비 횟수 검증) */
function scripted(...values: number[]): Rng & { remaining: () => number } {
  let i = 0;
  const rng = (() => {
    const v = values[i];
    if (v === undefined) throw new Error(`난수를 ${values.length}번보다 많이 불렀습니다`);
    i += 1;
    return v;
  }) as Rng & { remaining: () => number };
  rng.remaining = () => values.length - i;
  return rng;
}

/** 깊게 얼려서 엔진이 입력을 바꾸지 않는지 확인한다 */
function frozen(pet: Pet): Pet {
  Object.freeze(pet.stats);
  Object.freeze(pet.color);
  return Object.freeze(pet);
}

const HAPPY_STATS = { hunger: 80, happiness: 80, cleanliness: 80, friendship: 80 };
const ANNOYED_STATS = { hunger: 20, happiness: 20, cleanliness: 20, friendship: 20 };
const ACCEPT = 0.999; // 어떤 거부 확률(<1)에도 받아들이는 값
const NO_PENALTY = 0.999;

describe('stageForDay', () => {
  it('GAME_RULES 7장 경계대로 단계를 나눈다', () => {
    const { infantUntil, growingUntil, matureUntil } = BALANCE.stages;
    expect(stageForDay(1)).toBe('infant');
    expect(stageForDay(infantUntil)).toBe('infant');
    expect(stageForDay(infantUntil + 1)).toBe('growing');
    expect(stageForDay(growingUntil)).toBe('growing');
    expect(stageForDay(growingUntil + 1)).toBe('mature');
    expect(stageForDay(matureUntil)).toBe('mature');
    expect(stageForDay(matureUntil + 1)).toBe('senior');
    expect(stageForDay(500)).toBe('senior');
  });
});

describe('applyAction 검증 순서 (GAME_RULES 4장)', () => {
  it('1단계: 펫 상태 때문에 막히면 오류 코드를 돌려준다', () => {
    const rng = scripted();
    expect(applyAction(makePet({ status: 'left' }), 'feed', rng)).toEqual({
      ok: false,
      code: 'PET_NOT_ACTIVE',
    });
    expect(applyAction(makePet({ settlementPending: true }), 'feed', rng)).toEqual({
      ok: false,
      code: 'SETTLEMENT_PENDING',
    });
    expect(applyAction(makePet({ seniorPromptPending: true }), 'feed', rng)).toEqual({
      ok: false,
      code: 'SENIOR_CHOICE_PENDING',
    });
  });

  it('2단계: skipNextSlot이면 일과를 자동 소모하고 플래그를 끈다 (시간 조건보다 먼저)', () => {
    const pet = frozen(makePet({ slot: 'afternoon', skipNextSlot: true }));
    const rng = scripted();
    const result = applyAction(pet, 'sleep', rng);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.refused).toBe(true);
    expect(result.skipped).toBe(true);
    expect(result.deltas).toEqual({});
    expect(result.pet.skipNextSlot).toBe(false);
    expect(result.pet.stats).toEqual(pet.stats);
    expect(result.pet.stamina).toBe(pet.stamina);
    expect(result.needsSettlement).toBe(true);
    expect(rng.remaining()).toBe(0);
  });

  it('3단계: 오후에 재우기는 WRONG_SLOT이고 펫을 바꾸지 않는다', () => {
    const pet = frozen(makePet({ slot: 'afternoon', stamina: 10 }));
    expect(applyAction(pet, 'sleep', scripted())).toEqual({ ok: false, code: 'WRONG_SLOT' });
  });

  it('4단계: 체력이 비용보다 적으면 NOT_ENOUGH_STAMINA (일과를 쓰지 않음)', () => {
    const cost = -BALANCE.actions.wash.stamina;
    const pet = frozen(makePet({ stamina: cost - 1 }));
    expect(applyAction(pet, 'wash', scripted())).toEqual({
      ok: false,
      code: 'NOT_ENOUGH_STAMINA',
    });
    const exact = applyAction(makePet({ stamina: cost }), 'wash', scripted(ACCEPT, 0));
    expect(exact.ok).toBe(true);
  });

  it('체력 비용이 0인 혼자두기는 체력 0이어도 할 수 있다', () => {
    const result = applyAction(makePet({ stamina: 0 }), 'alone', scripted(ACCEPT));
    expect(result.ok && !result.refused).toBe(true);
  });

  it('5단계: 거부되면 일과는 쓰지만 체력과 스탯은 그대로다', () => {
    const pet = frozen(makePet({ mood: 'angry' }));
    const result = applyAction(pet, 'play', scripted(0));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.refused).toBe(true);
    expect(result.skipped).toBe(false);
    expect(result.deltas).toEqual({});
    expect(result.pet.stamina).toBe(pet.stamina);
    expect(result.pet.stats).toEqual(pet.stats);
    expect(result.pet.slot).toBe('afternoon');
    expect(result.penaltyEvent).toBeUndefined();
  });

  it('멘헤라는 행동을 받되 항상 거부하고 불이익 이벤트도 없다', () => {
    const rng = mulberry32(1);
    for (let i = 0; i < 200; i += 1) {
      const result = applyAction(makePet({ mood: 'broken', stats: ANNOYED_STATS }), 'feed', rng);
      expect(result.ok && result.refused).toBe(true);
      if (result.ok) expect(result.penaltyEvent).toBeUndefined();
    }
  });

  it('행복이면 거부하지 않는다', () => {
    const rng = mulberry32(2);
    for (let i = 0; i < 500; i += 1) {
      const result = applyAction(makePet({ mood: 'happy', stats: HAPPY_STATS }), 'snack', rng);
      expect(result.ok && !result.refused).toBe(true);
    }
  });
});

describe('거부 확률 (시드 고정, 10,000회)', () => {
  const RUNS = 10_000;
  const TOLERANCE = 0.02;

  function refusalRate(pet: Pet, seed: number): number {
    const rng = mulberry32(seed);
    let refused = 0;
    for (let i = 0; i < RUNS; i += 1) {
      const result = applyAction(pet, 'alone', rng);
      if (result.ok && result.refused) refused += 1;
    }
    return refused / RUNS;
  }

  it('분노는 25% ± 2%', () => {
    const rate = refusalRate(makePet({ mood: 'angry' }), 20261214);
    expect(Math.abs(rate - BALANCE.mood.refuseChance.angry)).toBeLessThanOrEqual(TOLERANCE);
  });

  it('짜증은 50% ± 2%', () => {
    const rate = refusalRate(makePet({ mood: 'annoyed', stats: ANNOYED_STATS }), 12345);
    expect(Math.abs(rate - BALANCE.mood.refuseChance.annoyed)).toBeLessThanOrEqual(TOLERANCE);
  });

  it('짜증일 때 받아들인 일과의 30% ± 2%에서 불이익 이벤트가 일어난다', () => {
    const rng = mulberry32(777);
    let accepted = 0;
    let penalties = 0;
    // 혼자두기 뒤에도 짜증이 유지되도록 행복도를 0으로 둔다
    const pet = makePet({
      mood: 'annoyed',
      stats: { hunger: 0, happiness: 0, cleanliness: 0, friendship: 0 },
    });
    for (let i = 0; i < RUNS * 2; i += 1) {
      const result = applyAction(pet, 'alone', rng);
      if (!result.ok || result.refused) continue;
      accepted += 1;
      if (result.penaltyEvent) penalties += 1;
    }
    const rate = penalties / accepted;
    expect(Math.abs(rate - BALANCE.mood.annoyedPenaltyChance)).toBeLessThanOrEqual(TOLERANCE);
  });
});

describe('applyAction 효과 (GAME_RULES 4장 표)', () => {
  it('밥주기: 체력 -5, 배부름 +30, 우정 +3, 오전 → 오후', () => {
    const pet = frozen(makePet());
    const result = applyAction(pet, 'feed', scripted(ACCEPT));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.pet.stamina).toBe(95);
    expect(result.pet.stats).toEqual({
      hunger: 80,
      happiness: 50,
      cleanliness: 50,
      friendship: 53,
    });
    expect(result.deltas).toEqual({ stamina: -5, hunger: 30, friendship: 3 });
    expect(result.pet.slot).toBe('afternoon');
    expect(result.needsSettlement).toBe(false);
  });

  it('간식주기·놀아주기·혼자두기의 변화량', () => {
    const cases: Array<[ActionType, Record<string, number>]> = [
      ['snack', { stamina: -5, happiness: 15, friendship: 5 }],
      ['play', { stamina: -20, friendship: 8 }],
      ['alone', { happiness: 25 }],
    ];
    for (const [action, expected] of cases) {
      const result = applyAction(makePet(), action, scripted(ACCEPT));
      expect(result.ok && result.deltas).toEqual(expected);
    }
  });

  it('씻기기: 청결 100, 행복 +0~10(난수), 우정 -5, 체력 -35', () => {
    const low = applyAction(makePet(), 'wash', scripted(ACCEPT, 0));
    expect(low.ok && low.pet.stats).toEqual({
      hunger: 50,
      happiness: 50,
      cleanliness: 100,
      friendship: 45,
    });
    expect(low.ok && low.deltas).toEqual({
      stamina: -35,
      cleanliness: 50,
      friendship: -5,
    });
    const high = applyAction(makePet(), 'wash', scripted(ACCEPT, 0.999));
    expect(high.ok && high.pet.stats.happiness).toBe(60);

    const rng = mulberry32(99);
    const seen = new Set<number>();
    for (let i = 0; i < 2000; i += 1) {
      const result = applyAction(makePet(), 'wash', rng);
      if (result.ok && !result.refused) seen.add(result.pet.stats.happiness - 50);
    }
    expect([...seen].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  });

  it('재우기: 오전에만, 체력 +60 (최대 100)', () => {
    const result = applyAction(makePet({ stamina: 30 }), 'sleep', scripted(ACCEPT));
    expect(result.ok && result.pet.stamina).toBe(90);
    const capped = applyAction(makePet({ stamina: 70 }), 'sleep', scripted(ACCEPT));
    expect(capped.ok && capped.pet.stamina).toBe(100);
    expect(capped.ok && capped.deltas).toEqual({ stamina: 30 });
  });

  it('스탯은 0~100으로 자르고 deltas는 실제 변화량만 담는다', () => {
    const result = applyAction(
      makePet({ stats: { hunger: 90, happiness: 50, cleanliness: 50, friendship: 99 } }),
      'feed',
      scripted(ACCEPT),
    );
    expect(result.ok && result.pet.stats.hunger).toBe(100);
    expect(result.ok && result.deltas).toEqual({ stamina: -5, hunger: 10, friendship: 1 });
  });

  it('행동 뒤 기분을 다시 계산한다', () => {
    const pet = makePet({
      mood: 'angry',
      stats: { hunger: 50, happiness: 70, cleanliness: 70, friendship: 70 },
    });
    const result = applyAction(pet, 'feed', scripted(ACCEPT));
    expect(result.ok && result.pet.mood).toBe('happy');
  });

  it('오후 행동은 정산이 필요하다고 알리고 slot은 그대로 둔다', () => {
    const result = applyAction(makePet({ slot: 'afternoon' }), 'feed', scripted(ACCEPT));
    expect(result.ok && result.needsSettlement).toBe(true);
    expect(result.ok && result.pet.slot).toBe('afternoon');
  });

  it('annoyedStreak은 행동으로 바뀌지 않는다 (정산 때만)', () => {
    const pet = makePet({ mood: 'annoyed', stats: ANNOYED_STATS, annoyedStreak: 2 });
    const result = applyAction(pet, 'alone', scripted(ACCEPT, NO_PENALTY));
    expect(result.ok && result.pet.annoyedStreak).toBe(2);
  });
});

describe('짜증 불이익 이벤트 (GAME_RULES 5.1)', () => {
  const events = penaltyEventIdSchema.options;
  const annoyed = () => makePet({ mood: 'annoyed', stats: ANNOYED_STATS });

  it('난수 순서: 거부 → 불이익 발생 → 이벤트 고르기 (균등)', () => {
    events.forEach((id, i) => {
      const rng = scripted(ACCEPT, 0, (i + 0.5) / events.length);
      const result = applyAction(annoyed(), 'feed', rng);
      expect(result.ok && result.penaltyEvent).toBe(id);
      expect(rng.remaining()).toBe(0);
    });
  });

  it('불이익이 안 나면 이벤트를 고르지 않는다', () => {
    const rng = scripted(ACCEPT, BALANCE.mood.annoyedPenaltyChance);
    const result = applyAction(annoyed(), 'feed', rng);
    expect(result.ok && result.penaltyEvent).toBeUndefined();
    expect(rng.remaining()).toBe(0);
  });

  it('효과를 적용하고 deltas에 더한다', () => {
    const pick = (id: string) => (events.indexOf(id as never) + 0.5) / events.length;

    const spill = applyAction(annoyed(), 'feed', scripted(ACCEPT, 0, pick('spillBowl')));
    expect(spill.ok && spill.pet.stats.hunger).toBe(20 + 30 - 15);
    expect(spill.ok && spill.deltas).toEqual({ stamina: -5, hunger: 15, friendship: 3 });

    const mud = applyAction(annoyed(), 'feed', scripted(ACCEPT, 0, pick('mudRoll')));
    expect(mud.ok && mud.pet.stats.cleanliness).toBe(0);

    const chew = applyAction(annoyed(), 'feed', scripted(ACCEPT, 0, pick('chewFurniture')));
    expect(chew.ok && chew.pet.stats.happiness).toBe(10);
    expect(chew.ok && chew.pet.stats.friendship).toBe(20 + 3 - 5);

    const cry = applyAction(annoyed(), 'feed', scripted(ACCEPT, 0, pick('cryAllNight')));
    expect(cry.ok && cry.pet.stamina).toBe(100 - 5 - 20);
    expect(cry.ok && cry.deltas.stamina).toBe(-25);

    const escape = applyAction(annoyed(), 'feed', scripted(ACCEPT, 0, pick('escapePen')));
    expect(escape.ok && escape.pet.skipNextSlot).toBe(true);
  });

  it('행동 뒤 짜증이 풀렸으면 불이익을 추첨하지 않는다', () => {
    const pet = makePet({
      mood: 'annoyed',
      stats: { hunger: 10, happiness: 60, cleanliness: 60, friendship: 30 },
    });
    // 행동 뒤 점수: 0.35*40 + 0.3*60 + 0.2*60 + 0.15*33 = 48.95 → angry
    const rng = scripted(ACCEPT);
    const result = applyAction(pet, 'feed', rng);
    expect(result.ok && result.pet.mood).toBe('angry');
    expect(result.ok && result.penaltyEvent).toBeUndefined();
    expect(rng.remaining()).toBe(0);
  });
});

describe('applyEventEffect', () => {
  it('스탯·체력을 더하고 0~100으로 자르며 skipNextSlot을 켠다', () => {
    const pet = frozen(makePet({ stamina: 30 }));
    const next = applyEventEffect(pet, { stamina: -40, hunger: 60, skipNextSlot: true });
    expect(next.stamina).toBe(0);
    expect(next.stats.hunger).toBe(100);
    expect(next.skipNextSlot).toBe(true);
    expect(pet.stamina).toBe(30);
  });
});

describe('settleDay (GAME_RULES 6장)', () => {
  it('하루 감소를 적용하고 0 아래로 내려가지 않는다', () => {
    const pet = makePet({
      slot: 'afternoon',
      stats: { hunger: 15, happiness: 50, cleanliness: 5, friendship: 50 },
    });
    const { after } = settleDay(frozen(pet), scripted());
    expect(after.stats).toEqual({ hunger: 0, happiness: 42, cleanliness: 0, friendship: 50 });
    expect(after.stamina).toBe(pet.stamina);
  });

  it('day +1, 오전으로, 정산 확인 대기를 켠다', () => {
    const pet = makePet({ day: 5, slot: 'afternoon' });
    const settlement = settleDay(pet, scripted());
    expect(settlement.day).toBe(5);
    expect(settlement.before).toBe(pet);
    expect(settlement.after.day).toBe(6);
    expect(settlement.after.slot).toBe('morning');
    expect(settlement.after.settlementPending).toBe(true);
  });

  it('수유기·노년기에는 성장 이벤트를 추첨하지 않는다 (난수를 쓰지 않음)', () => {
    for (const [stage, day] of [
      ['infant', 3],
      ['senior', 95],
    ] as const) {
      const rng = scripted();
      const settlement = settleDay(makePet({ stage, day, slot: 'afternoon' }), rng);
      expect(settlement.events).toEqual([]);
    }
  });

  it('발달기: 15% 안이면 좋음/나쁨 50:50 → 그 안에서 균등으로 하나', () => {
    const good = Object.keys(BALANCE.growthEvents.good);
    const bad = Object.keys(BALANCE.growthEvents.bad);
    good.forEach((id, i) => {
      const rng = scripted(0, 0, (i + 0.5) / good.length);
      const s = settleDay(makePet({ stage: 'growing', day: 30, slot: 'afternoon' }), rng);
      expect(s.events).toEqual([id]);
      expect(rng.remaining()).toBe(0);
    });
    bad.forEach((id, i) => {
      const rng = scripted(0, BALANCE.growthEventGoodChance, (i + 0.5) / bad.length);
      const s = settleDay(makePet({ stage: 'mature', day: 70, slot: 'afternoon' }), rng);
      expect(s.events).toEqual([id]);
    });
    const none = scripted(BALANCE.growthEventChance);
    expect(settleDay(makePet({ stage: 'growing', day: 30 }), none).events).toEqual([]);
    expect(none.remaining()).toBe(0);
  });

  it('성장 이벤트 빈도: 발달기 정산 10,000회 중 15% ± 2%', () => {
    const rng = mulberry32(4242);
    let count = 0;
    for (let i = 0; i < 10_000; i += 1) {
      if (settleDay(makePet({ stage: 'growing', day: 30 }), rng).events.length > 0) count += 1;
    }
    expect(Math.abs(count / 10_000 - BALANCE.growthEventChance)).toBeLessThanOrEqual(0.02);
  });

  it('순서: 감소 → 이벤트 → 기분 → day++ (감소 뒤에 이벤트를 더한다)', () => {
    const snackStash = Object.keys(BALANCE.growthEvents.good).indexOf('snackStash');
    const pet = makePet({
      stage: 'growing',
      day: 30,
      slot: 'afternoon',
      mood: 'angry',
      stats: { hunger: 10, happiness: 50, cleanliness: 50, friendship: 50 },
    });
    const s = settleDay(pet, scripted(0, 0, (snackStash + 0.5) / 4));
    // 감소 먼저: max(0, 10 - 20) + 40 = 40 (이벤트 먼저였다면 10 + 40 - 20 = 30)
    expect(s.after.stats.hunger).toBe(40);
    // 기분은 이벤트까지 반영한 스탯으로: 0.35*40 + 0.3*42 + 0.2*42 + 0.15*50 = 42.5 → angry
    expect(s.after.mood).toBe(computeMood(s.after.stats));
    expect(s.after.mood).toBe('angry');
    expect(s.after.day).toBe(31);
  });

  it('성장 이벤트로 기분이 바뀌면 moodChanged', () => {
    const contestWin = Object.keys(BALANCE.growthEvents.good).indexOf('contestWin');
    const pet = makePet({
      stage: 'growing',
      day: 30,
      mood: 'angry',
      stats: { hunger: 70, happiness: 50, cleanliness: 70, friendship: 60 },
    });
    const s = settleDay(pet, scripted(0, 0, (contestWin + 0.5) / 4));
    expect(s.after.mood).toBe('happy');
    expect(s.moodChanged).toBe(true);
  });

  it('짜증 정산마다 annoyedStreak +1, 아니면 0으로 되돌린다', () => {
    const annoyed = makePet({ mood: 'annoyed', stats: ANNOYED_STATS, annoyedStreak: 1 });
    expect(settleDay(annoyed, scripted()).after.annoyedStreak).toBe(2);

    const recovered = makePet({ mood: 'annoyed', stats: HAPPY_STATS, annoyedStreak: 2 });
    const s = settleDay(recovered, scripted());
    expect(s.after.annoyedStreak).toBe(0);
    expect(s.after.mood).toBe('happy');
  });

  it(`짜증 정산이 ${BALANCE.mood.brokenAfterAnnoyedSettlements}번 이어지면 멘헤라가 되고 되돌릴 수 없다`, () => {
    let pet = makePet({ mood: 'annoyed', stats: ANNOYED_STATS });
    for (let i = 1; i < BALANCE.mood.brokenAfterAnnoyedSettlements; i += 1) {
      pet = { ...settleDay(pet, scripted()).after, settlementPending: false };
      expect(pet.mood).toBe('annoyed');
    }
    const entered = settleDay(pet, scripted());
    expect(entered.after.mood).toBe('broken');
    expect(entered.after.brokenSettlements).toBe(0);
    expect(entered.moodChanged).toBe(true);

    const healed = settleDay(
      { ...entered.after, stats: HAPPY_STATS, settlementPending: false },
      scripted(),
    );
    expect(healed.after.mood).toBe('broken');
  });

  it(`멘헤라 진입 뒤 정산 ${BALANCE.mood.leaveAfterBrokenSettlements}번째에 떠난다 (진입한 정산은 세지 않음)`, () => {
    let pet = makePet({ mood: 'broken', annoyedStreak: 3, day: 10 });
    for (let i = 1; i < BALANCE.mood.leaveAfterBrokenSettlements; i += 1) {
      pet = { ...settleDay(pet, scripted()).after, settlementPending: false };
      expect(pet.status).toBe('alive');
      expect(pet.brokenSettlements).toBe(i);
    }
    const last = settleDay(pet, scripted());
    expect(last.after.status).toBe('left');
    // 떠나는 정산도 day를 넘긴다: 엔딩 요약 days = day - 1
    expect(last.after.day).toBe(10 + BALANCE.mood.leaveAfterBrokenSettlements);
  });

  it('성장 단계가 바뀌면 stageChanged를 알린다', () => {
    const { infantUntil, matureUntil } = BALANCE.stages;
    const s = settleDay(makePet({ day: infantUntil, stage: 'infant' }), scripted());
    expect(s.after.stage).toBe('growing');
    expect(s.stageChanged).toBe('growing');

    const same = settleDay(makePet({ day: 3, stage: 'infant' }), scripted());
    expect(same.stageChanged).toBeUndefined();

    const senior = settleDay(
      makePet({ day: matureUntil, stage: 'mature' }),
      scripted(BALANCE.growthEventChance),
    );
    expect(senior.stageChanged).toBe('senior');
  });

  it('노년기 선택 시점을 마친 정산에서 seniorPromptPending을 켠다', () => {
    const due = BALANCE.stages.matureUntil + BALANCE.seniorPromptEvery;
    const s = settleDay(makePet({ day: due, stage: 'senior' }), scripted());
    expect(s.after.seniorPromptPending).toBe(true);
    const notYet = settleDay(makePet({ day: due - 1, stage: 'senior' }), scripted());
    expect(notYet.after.seniorPromptPending).toBe(false);
  });

  it('skipNextSlot은 정산이 건드리지 않는다 (다음 날 오전에 소모)', () => {
    const s = settleDay(makePet({ skipNextSlot: true }), scripted());
    expect(s.after.skipNextSlot).toBe(true);
  });
});

describe('하루 흐름 (applyAction → settleDay)', () => {
  it('같은 시드면 같은 결과가 나온다', () => {
    function play(seed: number): Pet {
      const rng = mulberry32(seed);
      let pet = makePet();
      const plan: ActionType[] = ['feed', 'play', 'sleep', 'wash', 'snack', 'alone'];
      for (const action of plan) {
        const result = applyAction(pet, action, rng);
        if (!result.ok) {
          pet = { ...pet, slot: pet.slot === 'morning' ? 'afternoon' : 'morning' };
          continue;
        }
        pet = result.pet;
        if (result.needsSettlement) {
          pet = { ...settleDay(pet, rng).after, settlementPending: false };
        }
      }
      return pet;
    }
    expect(play(5)).toEqual(play(5));
    expect(play(5).day).toBe(4);
  });
});
