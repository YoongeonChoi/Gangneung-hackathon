import { audioSettingsSchema, type AudioSettings } from '@grooming/shared';
import { AUDIO_STORAGE_KEY, DEFAULT_AUDIO_SETTINGS } from './soundConfig.js';

export type SettingsStorage = Pick<Storage, 'getItem' | 'setItem'>;
export type AudioChannel = 'bgm' | 'sfx';

/** 저장된 설정을 읽는다. 없거나 형식이 틀리면 기본값 */
export function readAudioSettings(storage: SettingsStorage | null): AudioSettings {
  try {
    const raw = storage?.getItem(AUDIO_STORAGE_KEY);
    if (!raw) return DEFAULT_AUDIO_SETTINGS;
    const parsed = audioSettingsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : DEFAULT_AUDIO_SETTINGS;
  } catch {
    return DEFAULT_AUDIO_SETTINGS;
  }
}

/** 저장소를 쓸 수 없으면(사생활 보호 모드 등) 조용히 넘어간다. 이번 접속 동안은 메모리 값으로 동작 */
export function writeAudioSettings(storage: SettingsStorage | null, settings: AudioSettings): void {
  try {
    storage?.setItem(AUDIO_STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // 저장 실패는 무시
  }
}

export function clampVolume(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.min(1, Math.max(0, value));
}

export function mergeAudioSettings(
  current: AudioSettings,
  patch: Partial<AudioSettings>,
): AudioSettings {
  return {
    muted: patch.muted ?? current.muted,
    master: clampVolume(patch.master ?? current.master),
    bgm: clampVolume(patch.bgm ?? current.bgm),
    sfx: clampVolume(patch.sfx ?? current.sfx),
  };
}

/** 슬라이더 값 → 실제 배율. 제곱이라 슬라이더 절반이 귀에 절반쯤(-12dB)으로 들린다 */
export function sliderToGain(value: number): number {
  const v = clampVolume(value);
  return v * v;
}

/** 채널에 곱할 최종 배율 = 음소거 ? 0 : 전체 × 채널 */
export function channelGain(settings: AudioSettings, channel: AudioChannel): number {
  if (settings.muted) return 0;
  return sliderToGain(settings.master) * sliderToGain(settings[channel]);
}
