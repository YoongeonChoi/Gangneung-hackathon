import { BALANCE } from '@grooming/shared';

export const MAX_VOICE_DURATION_SEC = 5;

export function validateVoiceFileClient(file: File): string | null {
  if (file.size > BALANCE.upload.voiceMaxBytes) {
    return '울음소리 파일은 1MB 이하만 업로드할 수 있습니다.';
  }
  const allowed = BALANCE.upload.voiceAllowedMimes as readonly string[];
  if (!allowed.includes(file.type) && !file.type.startsWith('audio/')) {
    return 'MP3, M4A, WAV, OGG 형식의 오디오 파일만 지원합니다.';
  }
  return null;
}

export function getAudioDurationSec(file: File): Promise<number> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const audio = new Audio();
    audio.preload = 'metadata';
    audio.onloadedmetadata = () => {
      const duration = audio.duration;
      URL.revokeObjectURL(url);
      resolve(duration);
    };
    audio.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('오디오 길이를 확인할 수 없습니다.'));
    };
    audio.src = url;
  });
}
