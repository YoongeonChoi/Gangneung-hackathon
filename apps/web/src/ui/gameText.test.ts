import { describe, expect, it } from 'vitest';
import { BALANCE, type Pet } from '@grooming/shared';
import {
  ACTION_BLOCK_SHORT,
  ACTION_ORDER,
  actionBlockCode,
  actionBlockReason,
  actionCostText,
  actionEffectParts,
  actionEffectText,
  deltaText,
  eventEffectText,
  isGoodEvent,
  shouldWarn,
  signed,
} from './gameText.js';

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

describe('메인 화면 문구', () => {
  it('버튼 순서는 balance.actions 순서와 같다', () => {
    expect(ACTION_ORDER).toEqual(Object.keys(BALANCE.actions));
  });

  it('효과 설명은 BALANCE 수치로 만든다 (메인페이지 툴팁과 같음)', () => {
    expect(actionEffectText('feed')).toBe('배부름 +30 · 우정 +3 · 체력 -5');
    expect(actionEffectText('wash')).toBe('우정 -5 · 청결 100 · 행복 +0~10 · 체력 -35');
    expect(actionEffectText('sleep')).toBe('체력 +60');
    expect(actionEffectText('alone')).toBe('행복 +25 · 체력 소모 없음');
  });

  it('효과 설명은 "스탯 값" 덩어리로 나뉜다 (툴팁은 덩어리 사이에서만 줄을 바꾼다)', () => {
    expect(actionEffectParts('feed')).toEqual(['배부름 +30', '우정 +3', '체력 -5']);
    expect(actionEffectParts('feed').join(' · ')).toBe(actionEffectText('feed'));
  });

  it('이벤트 효과는 BALANCE 수치로 만들고 배부름·행복·청결·우정·체력 순서로 보여 준다', () => {
    const { good, bad } = BALANCE.growthEvents;
    expect(eventEffectText('shedding')).toBe(`청결 ${signed(bad.shedding.cleanliness)}`);
    expect(eventEffectText('lost')).toBe(
      `배부름 ${signed(bad.lost.hunger)} · 우정 ${signed(bad.lost.friendship)}`,
    );
    expect(eventEffectText('contestWin')).toBe(
      `행복 ${signed(good.contestWin.happiness)} · 우정 ${signed(good.contestWin.friendship)}`,
    );
    expect(eventEffectText('sunNap')).toBe(`체력 ${signed(good.sunNap.stamina)}`);
    expect(eventEffectText('escapePen')).toBe('다음 일과 쉼');
  });

  it('막힌 이유: 끝난 펫 → 오전에만 → 체력 부족', () => {
    expect(actionBlockReason(makePet({ status: 'left', slot: 'afternoon' }), 'sleep')).toBe(
      '이미 끝난 펫이에요',
    );
    expect(actionBlockReason(makePet({ slot: 'afternoon' }), 'sleep')).toBe(
      '오전에만 할 수 있어요',
    );
    expect(actionBlockReason(makePet({ stamina: 19 }), 'play')).toBe('체력이 부족해요');
    expect(actionBlockReason(makePet({ stamina: 0 }), 'alone')).toBeNull();
    expect(actionBlockReason(makePet({ stamina: 0 }), 'sleep')).toBeNull();
  });

  it('버튼 아래에는 체력 비용, 막혔으면 짧은 이유를 쓴다', () => {
    expect(ACTION_ORDER.map(actionCostText)).toEqual([
      '체력 -5',
      '체력 -5',
      '체력 -20',
      '체력 -35',
      '체력 +60',
      '체력 0',
    ]);
    const code = actionBlockCode(makePet({ slot: 'afternoon' }), 'sleep');
    expect(code).toBe('WRONG_SLOT');
    expect(code && ACTION_BLOCK_SHORT[code]).toBe('오전에만');
    expect(actionBlockCode(makePet({ stamina: 4 }), 'feed')).toBe('NOT_ENOUGH_STAMINA');
    expect(actionBlockCode(makePet(), 'feed')).toBeNull();
  });

  it('짜증이 한 번 더 이어지면 멘헤라가 될 때만 경고한다', () => {
    const edge = BALANCE.mood.brokenAfterAnnoyedSettlements - 1;
    expect(shouldWarn(makePet({ mood: 'annoyed', annoyedStreak: edge }))).toBe(true);
    expect(shouldWarn(makePet({ mood: 'annoyed', annoyedStreak: edge - 1 }))).toBe(false);
    expect(shouldWarn(makePet({ mood: 'broken', annoyedStreak: edge }))).toBe(false);
  });

  it('변화량은 게이지 순서로, 0은 빼고 보여준다', () => {
    expect(deltaText({ stamina: -35, friendship: -5, cleanliness: 50, happiness: 0 })).toBe(
      '청결 +50  우정 -5  체력 -35',
    );
    expect(deltaText({})).toBe('');
  });

  it('성장 이벤트의 좋음·나쁨을 balance.ts로 판단한다', () => {
    expect(isGoodEvent('sunNap')).toBe(true);
    expect(isGoodEvent('cold')).toBe(false);
    expect(isGoodEvent('spillBowl')).toBe(false);
  });
});
