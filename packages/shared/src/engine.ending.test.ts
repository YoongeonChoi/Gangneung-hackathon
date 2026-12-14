import { describe, expect, it } from 'vitest';
import {
  BALANCE,
  advanceBrokenSettlement,
  applySeniorChoice,
  buildEndingSummary,
  getActBlocker,
  getEndingKind,
  isSeniorPromptDue,
  markSeniorPromptIfDue,
  pickTopAction,
  type Pet,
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

const LEAVE_AFTER = BALANCE.mood.leaveAfterBrokenSettlements;
const MATURE_UNTIL = BALANCE.stages.matureUntil;
const EVERY = BALANCE.seniorPromptEvery;

describe('advanceBrokenSettlement (떠남)', () => {
  it('broken이 아니면 그대로 돌려준다', () => {
    const pet = makePet({ mood: 'annoyed', annoyedStreak: 2 });
    expect(advanceBrokenSettlement(pet)).toBe(pet);
  });

  it('broken이면 경과 정산 수를 1 올리고, 기준 전까지는 alive를 유지한다', () => {
    const pet = makePet({ mood: 'broken', brokenSettlements: 0 });
    const next = advanceBrokenSettlement(pet);
    expect(next.brokenSettlements).toBe(1);
    expect(next.status).toBe('alive');
    expect(next).not.toBe(pet);
    expect(pet.brokenSettlements).toBe(0);
  });

  it(`broken 진입 후 정산 ${LEAVE_AFTER}회째에 left가 된다`, () => {
    let pet = makePet({ mood: 'broken', brokenSettlements: 0 });
    for (let i = 1; i < LEAVE_AFTER; i += 1) {
      pet = advanceBrokenSettlement(pet);
      expect(pet.status).toBe('alive');
    }
    pet = advanceBrokenSettlement(pet);
    expect(pet.brokenSettlements).toBe(LEAVE_AFTER);
    expect(pet.status).toBe('left');
  });

  it('떠날 때 노년기 선택 대기도 함께 해제한다', () => {
    const pet = makePet({
      mood: 'broken',
      brokenSettlements: LEAVE_AFTER - 1,
      seniorPromptPending: true,
    });
    const next = advanceBrokenSettlement(pet);
    expect(next.status).toBe('left');
    expect(next.seniorPromptPending).toBe(false);
  });

  it('이미 끝난 펫은 바꾸지 않는다', () => {
    const left = makePet({ mood: 'broken', brokenSettlements: LEAVE_AFTER, status: 'left' });
    expect(advanceBrokenSettlement(left)).toBe(left);
    const released = makePet({ mood: 'broken', status: 'released' });
    expect(advanceBrokenSettlement(released)).toBe(released);
  });
});

describe('노년기 선택지 시점', () => {
  it(`노년기 ${EVERY}일째, ${EVERY * 2}일째를 마친 날에만 묻는다`, () => {
    expect(isSeniorPromptDue(MATURE_UNTIL)).toBe(false);
    expect(isSeniorPromptDue(MATURE_UNTIL + 1)).toBe(false);
    expect(isSeniorPromptDue(MATURE_UNTIL + EVERY - 1)).toBe(false);
    expect(isSeniorPromptDue(MATURE_UNTIL + EVERY)).toBe(true);
    expect(isSeniorPromptDue(MATURE_UNTIL + EVERY + 1)).toBe(false);
    expect(isSeniorPromptDue(MATURE_UNTIL + EVERY * 2)).toBe(true);
    expect(isSeniorPromptDue(0)).toBe(false);
    expect(isSeniorPromptDue(-EVERY)).toBe(false);
  });

  it('정산으로 day가 넘어간 뒤 방금 끝난 날(day - 1) 기준으로 선택 대기를 켠다', () => {
    const due = makePet({ stage: 'senior', day: MATURE_UNTIL + EVERY + 1 });
    expect(markSeniorPromptIfDue(due).seniorPromptPending).toBe(true);

    const notYet = makePet({ stage: 'senior', day: MATURE_UNTIL + EVERY });
    expect(markSeniorPromptIfDue(notYet)).toBe(notYet);
  });

  it('끝난 펫이나 이미 대기 중인 펫은 그대로 둔다', () => {
    const left = makePet({ stage: 'senior', day: MATURE_UNTIL + EVERY + 1, status: 'left' });
    expect(markSeniorPromptIfDue(left)).toBe(left);
    const pending = makePet({
      stage: 'senior',
      day: MATURE_UNTIL + EVERY + 1,
      seniorPromptPending: true,
    });
    expect(markSeniorPromptIfDue(pending)).toBe(pending);
  });
});

describe('applySeniorChoice (방생)', () => {
  const pending = makePet({
    stage: 'senior',
    day: MATURE_UNTIL + EVERY + 1,
    seniorPromptPending: true,
  });

  it('release면 released가 되고 대기가 풀린다', () => {
    const result = applySeniorChoice(pending, 'release');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ending).toBe('released');
    expect(result.pet.status).toBe('released');
    expect(result.pet.seniorPromptPending).toBe(false);
    expect(pending.status).toBe('alive');
  });

  it(`continue면 계속 키우고 ${EVERY}일 뒤 다시 묻는다`, () => {
    const result = applySeniorChoice(pending, 'continue');
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.ending).toBeNull();
    expect(result.pet.status).toBe('alive');
    expect(result.pet.seniorPromptPending).toBe(false);

    const nextDay = { ...result.pet, day: result.pet.day + 1 };
    expect(markSeniorPromptIfDue(nextDay).seniorPromptPending).toBe(false);
    const later = { ...result.pet, day: result.pet.day + EVERY };
    expect(markSeniorPromptIfDue(later).seniorPromptPending).toBe(true);
  });

  it('대기 중이 아니면 notPending, 끝난 펫이면 notActive', () => {
    expect(applySeniorChoice(makePet(), 'release')).toEqual({ ok: false, reason: 'notPending' });
    expect(
      applySeniorChoice(makePet({ status: 'left', seniorPromptPending: true }), 'release'),
    ).toEqual({ ok: false, reason: 'notActive' });
  });
});

describe('getActBlocker', () => {
  it('끝난 펫 → 정산 확인 전 → 노년기 선택 전 순서로 막는다', () => {
    expect(getActBlocker(makePet())).toBeNull();
    expect(getActBlocker(makePet({ mood: 'broken' }))).toBeNull();
    expect(getActBlocker(makePet({ seniorPromptPending: true }))).toBe('SENIOR_CHOICE_PENDING');
    expect(getActBlocker(makePet({ seniorPromptPending: true, settlementPending: true }))).toBe(
      'SETTLEMENT_PENDING',
    );
    expect(
      getActBlocker(
        makePet({ status: 'released', seniorPromptPending: true, settlementPending: true }),
      ),
    ).toBe('PET_NOT_ACTIVE');
    expect(getActBlocker(makePet({ status: 'left' }))).toBe('PET_NOT_ACTIVE');
  });
});

describe('엔딩 요약', () => {
  it('가장 많이 한 행동을 고르고, 동률이면 행동 목록 순서(feed→alone)로 정한다', () => {
    expect(pickTopAction({})).toBeNull();
    expect(pickTopAction({ feed: 0, play: 0 })).toBeNull();
    expect(pickTopAction({ feed: 2, play: 5, alone: 1 })).toBe('play');
    expect(pickTopAction({ alone: 3, snack: 3 })).toBe('snack');
  });

  it('함께한 일수는 정산을 마친 날 수(day - 1), 우정도는 최종 값이다', () => {
    const pet = makePet({
      day: MATURE_UNTIL + EVERY + 1,
      status: 'released',
      stats: { hunger: 10, happiness: 20, cleanliness: 30, friendship: 77 },
    });
    expect(buildEndingSummary(pet, { wash: 4, feed: 9 })).toEqual({
      days: MATURE_UNTIL + EVERY,
      friendship: 77,
      topAction: 'feed',
    });
    expect(buildEndingSummary(makePet({ day: 1 }), {}).days).toBe(0);
  });

  it('getEndingKind는 끝난 펫에만 엔딩 종류를 준다', () => {
    expect(getEndingKind(makePet())).toBeNull();
    expect(getEndingKind(makePet({ mood: 'broken' }))).toBeNull();
    expect(getEndingKind(makePet({ status: 'left' }))).toBe('left');
    expect(getEndingKind(makePet({ status: 'released' }))).toBe('released');
  });
});
