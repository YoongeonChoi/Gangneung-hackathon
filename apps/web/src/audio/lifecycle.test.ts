import { describe, expect, it } from 'vitest';
import { installAudioLifecycle, type AudioLifecycleTarget } from './lifecycle.js';

class FakeDocument extends EventTarget implements AudioLifecycleTarget {
  visibilityState: DocumentVisibilityState = 'visible';
}

function fakeManager() {
  const calls = { unlock: 0, hidden: [] as boolean[] };
  return {
    calls,
    unlock: () => {
      calls.unlock += 1;
    },
    setHidden: (hidden: boolean) => {
      calls.hidden.push(hidden);
    },
  };
}

describe('installAudioLifecycle', () => {
  it('첫 활성화 입력에서 한 번만 잠금을 푼다', () => {
    const doc = new FakeDocument();
    const manager = fakeManager();
    const activation = { isActive: false };
    installAudioLifecycle(doc, manager, activation);

    // 터치의 pointerdown처럼 활성화로 인정되지 않는 입력은 건너뛴다
    doc.dispatchEvent(new Event('pointerdown'));
    expect(manager.calls.unlock).toBe(0);

    activation.isActive = true;
    doc.dispatchEvent(new Event('touchend'));
    doc.dispatchEvent(new Event('click'));
    doc.dispatchEvent(new Event('keydown'));
    expect(manager.calls.unlock).toBe(1);
  });

  it('활성화 정보를 모르는 브라우저는 첫 입력에서 푼다', () => {
    const doc = new FakeDocument();
    const manager = fakeManager();
    installAudioLifecycle(doc, manager, undefined);
    doc.dispatchEvent(new Event('keydown'));
    expect(manager.calls.unlock).toBe(1);
  });

  it('탭 숨김을 알리고, 정리하면 더 듣지 않는다', () => {
    const doc = new FakeDocument();
    const manager = fakeManager();
    const uninstall = installAudioLifecycle(doc, manager, { isActive: true });
    expect(manager.calls.hidden).toEqual([false]);

    doc.visibilityState = 'hidden';
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(manager.calls.hidden).toEqual([false, true]);

    uninstall();
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    doc.dispatchEvent(new Event('click'));
    expect(manager.calls.hidden).toEqual([false, true]);
    expect(manager.calls.unlock).toBe(0);
  });
});
