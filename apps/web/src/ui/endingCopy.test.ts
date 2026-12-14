import { describe, expect, it } from 'vitest';
import { buildLeaveLetter, endingTitle } from './endingCopy.js';
import { withJosa } from './korean.js';

describe('withJosa', () => {
  it('받침 유무에 따라 조사를 고른다', () => {
    expect(withJosa('초코', '이', '가')).toBe('초코가');
    expect(withJosa('멍멍', '이', '가')).toBe('멍멍이');
    expect(withJosa('달', '을', '를')).toBe('달을');
    expect(withJosa('나비', '을', '를')).toBe('나비를');
  });

  it('한글이 아니면 두 형태를 함께 쓴다', () => {
    expect(withJosa('Max', '이', '가')).toBe('Max이(가)');
    expect(withJosa('', '이', '가')).toBe('이(가)');
  });
});

describe('엔딩 문구', () => {
  it('떠남 편지에 함께한 일수, 가장 많이 한 행동, 이름이 들어간다', () => {
    const letter = buildLeaveLetter('초코', { days: 42, friendship: 12, topAction: 'play' });
    const text = letter.paragraphs.join(' ');
    expect(text).toContain('42일');
    expect(text).toContain('같이 놀아 준 날들');
    expect(letter.signature).toBe('— 초코');
  });

  it('행동 기록이나 일수가 없어도 문장이 깨지지 않는다', () => {
    const letter = buildLeaveLetter('초코', { days: 0, friendship: 0, topAction: null });
    const text = letter.paragraphs.join(' ');
    expect(text).not.toContain('0일');
    expect(text).not.toContain('null');
    expect(text).not.toContain('undefined');
  });

  it('엔딩 제목에 맞는 조사를 쓴다', () => {
    expect(endingTitle('left', '멍멍')).toBe('멍멍이 떠났어요');
    expect(endingTitle('released', '초코')).toBe('초코를 들판으로 보내 주었어요');
  });
});
