import type { ActionType, Mood } from '@grooming/shared';
import { ACTION_SFX, BROKEN_CRY_VOLUME, SOUND_RATE, type SfxId } from './soundConfig.js';

/** 한 상황에서 낼 소리. 음량은 채널 음량을 곱하기 전 배율 */
export interface CryCue {
  rate: number;
  volume: number;
}

export interface SfxCue {
  id: SfxId;
  rate: number;
}

export interface SoundCue {
  cry: CryCue | null;
  sfx: SfxCue | null;
}

function cryFor(rate: number, mood: Mood): CryCue {
  return { rate, volume: mood === 'broken' ? BROKEN_CRY_VOLUME : 1 };
}

/** 캐릭터 터치: 울음소리 1.0, 멘헤라면 0.7·50% */
export function planTouch(mood: Mood): SoundCue {
  const rate = mood === 'broken' ? SOUND_RATE.brokenTouch : SOUND_RATE.touch;
  return { cry: cryFor(rate, mood), sfx: null };
}

/**
 * 행동 결과(actionResult)를 받은 뒤 부른다. mood는 결과 상태의 기분.
 * 거부: 울음소리 0.8만. 성공: 울음소리 + 행동 효과음을 행복 1.15 / 그 밖 0.9로.
 */
export function planAction(action: ActionType, mood: Mood, refused: boolean): SoundCue {
  if (refused) return { cry: cryFor(SOUND_RATE.refuse, mood), sfx: null };
  const rate = mood === 'happy' ? SOUND_RATE.actionHappy : SOUND_RATE.actionUpset;
  const id = ACTION_SFX[action];
  return { cry: cryFor(rate, mood), sfx: id ? { id, rate } : null };
}

export function planSettle(): SoundCue {
  return { cry: null, sfx: { id: 'sfx-settle', rate: SOUND_RATE.plain } };
}

export function planEvent(good: boolean): SoundCue {
  return {
    cry: null,
    sfx: { id: good ? 'sfx-event-good' : 'sfx-event-bad', rate: SOUND_RATE.plain },
  };
}

/** 떠남 엔딩: 울음소리 0.75 한 번 (배경음악은 멈춘다) */
export function planLeaveEnding(): SoundCue {
  return { cry: { rate: SOUND_RATE.leaveEnding, volume: 1 }, sfx: null };
}
