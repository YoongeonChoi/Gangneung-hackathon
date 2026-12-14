import type { ActionType, AudioSettings } from '@grooming/shared';

/**
 * 소리 연출 값 (DESIGN.md 6장). 게임 밸런스가 아니라 화면 연출 값이라 balance.ts가 아닌 여기 둔다.
 * 값을 바꾸면 DESIGN.md 6장도 같이 고친다.
 */

/** public/assets/sfx/ 안의 효과음 (ASSETS.md) */
export const SFX_IDS = [
  'sfx-eat',
  'sfx-snack',
  'sfx-ball',
  'sfx-splash',
  'sfx-snore',
  'sfx-settle',
  'sfx-event-good',
  'sfx-event-bad',
] as const;
export type SfxId = (typeof SFX_IDS)[number];

/** 친구 울음소리가 없거나 불러오지 못했을 때 쓰는 울음소리 */
export const DEFAULT_CRY_ID = 'sfx-cry-default';
export const BGM_ID = 'bgm-room';
export type AssetSoundId = SfxId | typeof DEFAULT_CRY_ID | typeof BGM_ID;
export const ASSET_SOUND_IDS: readonly AssetSoundId[] = [...SFX_IDS, DEFAULT_CRY_ID, BGM_ID];

export const SOUND_ASSET_BASE = '/assets/sfx/';
/** 브라우저가 앞에서부터 재생할 수 있는 형식을 고른다 (Safari 일부는 OGG 불가 → MP3) */
export const SOUND_FORMATS = ['ogg', 'mp3'] as const;

export function assetSources(id: AssetSoundId, base = SOUND_ASSET_BASE): string[] {
  return SOUND_FORMATS.map((ext) => `${base}${id}.${ext}`);
}

/** 행동 효과음. 혼자 두기는 효과음 없이 울음소리만 낸다 */
export const ACTION_SFX: Record<ActionType, SfxId | null> = {
  feed: 'sfx-eat',
  snack: 'sfx-snack',
  play: 'sfx-ball',
  wash: 'sfx-splash',
  sleep: 'sfx-snore',
  alone: null,
};

/** 상황별 재생 속도. 울음소리와 행동 효과음에 같이 쓴다 (음 높이도 함께 바뀐다) */
export const SOUND_RATE = {
  touch: 1,
  actionHappy: 1.15,
  /** 분노·짜증(과 멘헤라) */
  actionUpset: 0.9,
  refuse: 0.8,
  brokenTouch: 0.7,
  leaveEnding: 0.75,
  /** 정산·이벤트 효과음 */
  plain: 1,
} as const;

/** 멘헤라일 때 울음소리 음량 배율 */
export const BROKEN_CRY_VOLUME = 0.5;

/** 울음소리가 나는 동안 배경음악을 낮추는 배율과 페이드 시간 */
export const BGM_DUCK = { ratio: 0.4, downMs: 120, upMs: 450 } as const;
export const BGM_FADE = { inMs: 1500, outMs: 400 } as const;

export const AUDIO_STORAGE_KEY = 'go:audio';
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = {
  muted: false,
  master: 0.8,
  bgm: 0.6,
  sfx: 1,
};
