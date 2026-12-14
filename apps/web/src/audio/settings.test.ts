import { describe, expect, it } from 'vitest';
import {
  channelGain,
  mergeAudioSettings,
  readAudioSettings,
  sliderToGain,
  writeAudioSettings,
  type SettingsStorage,
} from './settings.js';
import { AUDIO_STORAGE_KEY, DEFAULT_AUDIO_SETTINGS } from './soundConfig.js';

function memoryStorage(initial: Record<string, string> = {}): SettingsStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

describe('소리 설정 저장', () => {
  it('저장된 값을 읽고, 없거나 틀리면 기본값', () => {
    const saved = { muted: true, master: 0.5, bgm: 0.2, sfx: 0.9 };
    expect(
      readAudioSettings(memoryStorage({ [AUDIO_STORAGE_KEY]: JSON.stringify(saved) })),
    ).toEqual(saved);
    expect(readAudioSettings(memoryStorage())).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(readAudioSettings(memoryStorage({ [AUDIO_STORAGE_KEY]: '{oops' }))).toEqual(
      DEFAULT_AUDIO_SETTINGS,
    );
    expect(
      readAudioSettings(memoryStorage({ [AUDIO_STORAGE_KEY]: '{"muted":false,"master":3}' })),
    ).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(readAudioSettings(null)).toEqual(DEFAULT_AUDIO_SETTINGS);
  });

  it('저장소가 막혀 있어도 던지지 않는다', () => {
    const broken: SettingsStorage = {
      getItem: () => {
        throw new Error('blocked');
      },
      setItem: () => {
        throw new Error('blocked');
      },
    };
    expect(readAudioSettings(broken)).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(() => writeAudioSettings(broken, DEFAULT_AUDIO_SETTINGS)).not.toThrow();
  });

  it('바꾼 값만 합치고 0~1로 자른다', () => {
    expect(mergeAudioSettings(DEFAULT_AUDIO_SETTINGS, { bgm: 1.4, sfx: -1 })).toEqual({
      ...DEFAULT_AUDIO_SETTINGS,
      bgm: 1,
      sfx: 0,
    });
    expect(mergeAudioSettings(DEFAULT_AUDIO_SETTINGS, { master: Number.NaN }).master).toBe(0);
  });
});

describe('채널 음량', () => {
  it('슬라이더 값의 제곱을 쓴다', () => {
    expect(sliderToGain(1)).toBe(1);
    expect(sliderToGain(0.5)).toBe(0.25);
    expect(sliderToGain(0)).toBe(0);
  });

  it('전체 × 채널, 음소거면 0', () => {
    const settings = { muted: false, master: 0.5, bgm: 1, sfx: 0.5 };
    expect(channelGain(settings, 'bgm')).toBeCloseTo(0.25);
    expect(channelGain(settings, 'sfx')).toBeCloseTo(0.0625);
    expect(channelGain({ ...settings, muted: true }, 'bgm')).toBe(0);
  });
});
