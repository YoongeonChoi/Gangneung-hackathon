import { describe, expect, it } from 'vitest';
import { BALANCE } from '@grooming/shared';
import { UploadValidationError, validateFaceFile, validateVoiceFile } from './validation.js';

function createFakeWebpFile(size = 32, type = 'image/webp'): File {
  const bytes = new Uint8Array(size);
  // RIFF....WEBP
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], 0);
  return new File([bytes], 'face.webp', { type });
}

describe('validateFaceFile', () => {
  it('유효한 WebP 파일을 통과시킨다', async () => {
    const file = createFakeWebpFile(64);
    const result = await validateFaceFile(file);
    expect(result.mime).toBe('image/webp');
    expect(result.bytes.byteLength).toBe(64);
  });

  it('image/webp가 아닌 MIME 타입을 거부한다', async () => {
    const file = new File([new Uint8Array(32)], 'face.png', { type: 'image/png' });
    await expect(validateFaceFile(file)).rejects.toThrow(UploadValidationError);
  });

  it('매직 바이트가 WebP가 아니면 거부한다', async () => {
    const file = new File([new Uint8Array(32)], 'fake.webp', { type: 'image/webp' });
    await expect(validateFaceFile(file)).rejects.toThrow('유효한 WebP 이미지 파일이 아닙니다.');
  });

  it('200KB 초과 파일을 거부한다', async () => {
    const file = createFakeWebpFile(BALANCE.upload.faceMaxBytes + 1);
    await expect(validateFaceFile(file)).rejects.toThrow(UploadValidationError);
  });
});

describe('validateVoiceFile', () => {
  it('파일이 없으면 null을 반환한다', async () => {
    expect(await validateVoiceFile(null)).toBeNull();
    expect(await validateVoiceFile(undefined)).toBeNull();
  });

  it('유효한 오디오 파일을 통과시킨다', async () => {
    const file = new File([new Uint8Array(128)], 'voice.mp3', { type: 'audio/mpeg' });
    const result = await validateVoiceFile(file);
    expect(result?.mime).toBe('audio/mpeg');
    expect(result?.bytes.byteLength).toBe(128);
  });

  it('1MB 초과 오디오 파일을 거부한다', async () => {
    const file = new File([new Uint8Array(BALANCE.upload.voiceMaxBytes + 1)], 'voice.mp3', {
      type: 'audio/mpeg',
    });
    await expect(validateVoiceFile(file)).rejects.toThrow(UploadValidationError);
  });
});
