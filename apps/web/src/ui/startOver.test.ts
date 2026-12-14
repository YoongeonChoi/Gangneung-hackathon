import { describe, expect, it, vi } from 'vitest';
import { START_OVER_FAILED_TEXT, startOver, startOverKeyAction } from './startOver.js';

function key(overrides: Partial<KeyboardEvent> = {}) {
  return {
    key: 'F1',
    repeat: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
    ...overrides,
  };
}

describe('startOverKeyAction', () => {
  it('F1 한 번은 처음부터 다시', () => {
    expect(startOverKeyAction(key())).toBe('start');
  });

  it('꾹 눌러 반복되는 F1은 브라우저 도움말만 막고 다시 실행하지 않는다', () => {
    expect(startOverKeyAction(key({ repeat: true }))).toBe('block');
  });

  it('다른 키, 조합 키는 건드리지 않는다', () => {
    expect(startOverKeyAction(key({ key: 'F2' }))).toBe('ignore');
    expect(startOverKeyAction(key({ key: 'Escape' }))).toBe('ignore');
    expect(startOverKeyAction(key({ shiftKey: true }))).toBe('ignore');
    expect(startOverKeyAction(key({ ctrlKey: true }))).toBe('ignore');
    expect(startOverKeyAction(key({ altKey: true }))).toBe('ignore');
    expect(startOverKeyAction(key({ metaKey: true }))).toBe('ignore');
  });
});

describe('startOver', () => {
  it('연결을 먼저 끊고 서버에서 지운다 (지운 직후 "펫을 찾을 수 없어요" 창이 비치지 않게)', async () => {
    const calls: string[] = [];
    const result = await startOver({
      stopSession: () => calls.push('stop'),
      resumeSession: () => calls.push('resume'),
      deleteSavedPet: async () => {
        calls.push('delete');
      },
    });
    expect(result).toEqual({ ok: true });
    expect(calls).toEqual(['stop', 'delete']);
  });

  it('지우지 못하면 연결을 되살리고 안내 문구를 돌려준다', async () => {
    const resumeSession = vi.fn();
    const result = await startOver({
      stopSession: () => undefined,
      resumeSession,
      deleteSavedPet: () => Promise.reject(new Error('HTTP 500')),
    });
    expect(result).toEqual({ ok: false, message: START_OVER_FAILED_TEXT });
    expect(resumeSession).toHaveBeenCalledOnce();
  });
});
