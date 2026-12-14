import { useEffect, useRef } from 'react';

/**
 * 어느 화면에서든 이 키를 누르면 지금 펫을 서버에서 지우고 처음(생성 1단계)부터 다시 한다.
 * 체험 부스에서 다음 사람에게 넘길 때 쓴다. 화면에는 보이지 않는 운영용 단축키다
 */
export const START_OVER_KEY = 'F1';

export const START_OVER_FAILED_TEXT =
  '처음으로 돌아가지 못했어요. 인터넷 연결을 확인하고 F1을 다시 눌러 주세요.';

type KeyInput = Pick<
  KeyboardEvent,
  'key' | 'repeat' | 'altKey' | 'ctrlKey' | 'metaKey' | 'shiftKey'
>;

/**
 * start: 처음부터 다시 / block: 브라우저 기본 동작(F1 도움말)만 막는다(꾹 눌러 반복될 때) /
 * ignore: 다른 키나 조합 키(Shift+F1 등)는 건드리지 않는다
 */
export function startOverKeyAction(event: KeyInput): 'start' | 'block' | 'ignore' {
  if (event.key !== START_OVER_KEY) return 'ignore';
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return 'ignore';
  return event.repeat ? 'block' : 'start';
}

export interface StartOverSteps {
  /** 지금 연결을 끊는다. 지운 뒤 서버가 보내는 PET_NOT_FOUND 창이 잠깐 비치지 않게 먼저 끊는다 */
  stopSession: () => void;
  /** 지우지 못했을 때 연결을 되살린다 */
  resumeSession: () => void;
  /** 서버에서 펫을 지우고 이 기기의 접근 정보를 비운다 */
  deleteSavedPet: () => Promise<void>;
}

export type StartOverResult = { ok: true } | { ok: false; message: string };

/** 연결 끊기 → 서버 삭제. 실패하면 연결을 되살리고 안내 문구를 돌려준다 (화면 전환은 부른 쪽이 한다) */
export async function startOver(steps: StartOverSteps): Promise<StartOverResult> {
  steps.stopSession();
  try {
    await steps.deleteSavedPet();
    return { ok: true };
  } catch {
    steps.resumeSession();
    return { ok: false, message: START_OVER_FAILED_TEXT };
  }
}

/** 창 전체에서 F1을 듣는다. onStartOver는 늘 최신 것을 부른다 */
export function useStartOverKey(onStartOver: () => void): void {
  const latest = useRef(onStartOver);
  useEffect(() => {
    latest.current = onStartOver;
  });
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent): void => {
      const action = startOverKeyAction(event);
      if (action === 'ignore') return;
      event.preventDefault();
      if (action === 'start') latest.current();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
}
