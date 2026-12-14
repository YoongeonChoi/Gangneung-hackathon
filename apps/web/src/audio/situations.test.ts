import { describe, expect, it } from 'vitest';
import { planAction, planEvent, planLeaveEnding, planSettle, planTouch } from './situations.js';

describe('상황별 소리 (DESIGN.md 6장)', () => {
  it('터치는 울음소리 1.0, 멘헤라는 0.7·50%', () => {
    expect(planTouch('happy')).toEqual({ cry: { rate: 1, volume: 1 }, sfx: null });
    expect(planTouch('annoyed')).toEqual({ cry: { rate: 1, volume: 1 }, sfx: null });
    expect(planTouch('broken')).toEqual({ cry: { rate: 0.7, volume: 0.5 }, sfx: null });
  });

  it('행동 성공은 울음소리와 효과음을 행복 1.15 / 분노·짜증 0.9로 낸다', () => {
    expect(planAction('feed', 'happy', false)).toEqual({
      cry: { rate: 1.15, volume: 1 },
      sfx: { id: 'sfx-eat', rate: 1.15 },
    });
    expect(planAction('play', 'angry', false)).toEqual({
      cry: { rate: 0.9, volume: 1 },
      sfx: { id: 'sfx-ball', rate: 0.9 },
    });
    expect(planAction('wash', 'annoyed', false).sfx).toEqual({ id: 'sfx-splash', rate: 0.9 });
    expect(planAction('snack', 'happy', false).sfx?.id).toBe('sfx-snack');
    expect(planAction('sleep', 'happy', false).sfx?.id).toBe('sfx-snore');
  });

  it('혼자 두기는 효과음 없이 울음소리만', () => {
    expect(planAction('alone', 'happy', false)).toEqual({
      cry: { rate: 1.15, volume: 1 },
      sfx: null,
    });
  });

  it('거부는 울음소리 0.8만, 멘헤라면 50%', () => {
    expect(planAction('feed', 'happy', true)).toEqual({ cry: { rate: 0.8, volume: 1 }, sfx: null });
    expect(planAction('feed', 'broken', true)).toEqual({
      cry: { rate: 0.8, volume: 0.5 },
      sfx: null,
    });
  });

  it('정산·이벤트는 효과음만, 떠남 엔딩은 울음소리 0.75', () => {
    expect(planSettle()).toEqual({ cry: null, sfx: { id: 'sfx-settle', rate: 1 } });
    expect(planEvent(true).sfx?.id).toBe('sfx-event-good');
    expect(planEvent(false).sfx?.id).toBe('sfx-event-bad');
    expect(planLeaveEnding()).toEqual({ cry: { rate: 0.75, volume: 1 }, sfx: null });
  });
});
