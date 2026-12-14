/** 사용자 활성화(user activation)를 주는 입력. 터치의 pointerdown은 활성화가 아니라 pointerup·touchend까지 본다 */
const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'touchend', 'click', 'keydown'] as const;

export interface AudioLifecycleTarget extends EventTarget {
  readonly visibilityState: DocumentVisibilityState;
}

export interface AudioLifecycleManager {
  unlock(): void;
  setHidden(hidden: boolean): void;
}

/**
 * 앱 전체의 첫 입력에서 오디오 잠금을 풀고, 탭 숨김을 알린다.
 * 캡처 단계에서 들어 React 핸들러보다 먼저 풀리므로, 첫 입력이 캐릭터 터치여도 그 소리가 난다.
 * 활성화로 인정되지 않는 입력(예: Esc 키)은 건너뛰고 다음 입력을 기다린다.
 */
export function installAudioLifecycle(
  target: AudioLifecycleTarget,
  manager: AudioLifecycleManager,
  activation: { readonly isActive: boolean } | undefined = globalThis.navigator?.userActivation,
): () => void {
  const options = { capture: true, passive: true } as const;

  const removeUnlock = (): void => {
    UNLOCK_EVENTS.forEach((type) => target.removeEventListener(type, onInput, options));
  };
  function onInput(): void {
    if (activation && !activation.isActive) return;
    manager.unlock();
    removeUnlock();
  }
  const onVisibility = (): void => manager.setHidden(target.visibilityState === 'hidden');

  UNLOCK_EVENTS.forEach((type) => target.addEventListener(type, onInput, options));
  target.addEventListener('visibilitychange', onVisibility);
  onVisibility();

  return () => {
    removeUnlock();
    target.removeEventListener('visibilitychange', onVisibility);
  };
}
