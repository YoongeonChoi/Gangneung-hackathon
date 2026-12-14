import { useSyncExternalStore } from 'react';
import type { AudioSettings, Pet } from '@grooming/shared';
import { getPetVoiceUrl } from '../net/petApi.js';
import { createHowlerBackend } from './howlerBackend.js';
import { installAudioLifecycle } from './lifecycle.js';
import { prepareCryUrl } from './petCry.js';
import type { SettingsStorage } from './settings.js';
import { SoundManager } from './soundManager.js';

function browserStorage(): SettingsStorage | null {
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

/** 앱 전체가 함께 쓰는 사운드 매니저. Howl은 첫 입력 뒤에 만든다 */
export const sound = new SoundManager({
  backend: createHowlerBackend(),
  storage: browserStorage(),
  prepareCry: prepareCryUrl,
  revokeUrl: (url) => URL.revokeObjectURL(url),
});

/** main.tsx에서 한 번 부른다: 첫 입력 잠금 해제 + 배경음악 예약 */
export function startAudio(doc: Document = document): () => void {
  const uninstall = installAudioLifecycle(doc, sound);
  sound.startBgm();
  return uninstall;
}

/** 펫 상태를 받은 곳에서 부른다. 울음소리가 없으면 기본 울음소리 */
export function setPetVoice(pet: Pick<Pet, 'id' | 'hasVoice'> | null): void {
  void sound.setPetCry(pet?.hasVoice ? getPetVoiceUrl(pet.id) : null);
}

export function useSoundSettings(): AudioSettings {
  return useSyncExternalStore(sound.subscribe, sound.getSettings);
}

export function useAudioUnlocked(): boolean {
  return useSyncExternalStore(sound.subscribe, sound.isUnlocked);
}
