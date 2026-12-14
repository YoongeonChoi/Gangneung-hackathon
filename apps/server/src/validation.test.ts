import { describe, expect, it } from 'vitest';
import { BALANCE } from '@grooming/shared';
import { UploadValidationError, validateFaceFile, validateVoiceFile } from './validation.js';

function createFakeWebpFile(size = 32, type = 'image/webp'): File {
  const bytes = new Uint8Array(size);
  bytes.set([0x52, 0x49, 0x46, 0x46, 0x00, 0x00, 0x00, 0x00, 0x57, 0x45, 0x42, 0x50], 0);
  return new File([bytes], 'face.webp', { type });
}

function createFakeJpegFile(size = 32): File {
  const bytes = new Uint8Array(size);
  bytes.set([0xff, 0xd8, 0xff, 0xe0], 0);
  return new File([bytes], 'face.jpg', { type: 'image/jpeg' });
}

function createFakeMp3File(size = 64): File {
  const bytes = new Uint8Array(size);
  bytes.set([0x49, 0x44, 0x33, 0x03], 0); // ID3
  return new File([bytes], 'voice.mp3', { type: 'audio/mpeg' });
}

describe('validateFaceFile', () => {
  it('유효한 WebP 및 JPEG 파일을 통과시킨다', async () => {
    const webp = await validateFaceFile(createFakeWebpFile(64));
    expect(webp.mime).toBe('image/webp');

    const jpeg = await validateFaceFile(createFakeJpegFile(64));
    expect(jpeg.mime).toBe('image/jpeg');
  });

  it('허용되지 않는 MIME 타입을 거부한다', async () => {
    const file = new File([new Uint8Array(32)], 'face.png', { type: 'image/png' });
    await expect(validateFaceFile(file)).rejects.toThrow(UploadValidationError);
  });

  it('매직 바이트가 일치하지 않으면 거부한다', async () => {
    const file = new File([new Uint8Array(32)], 'fake.webp', { type: 'image/webp' });
    await expect(validateFaceFile(file)).rejects.toThrow(UploadValidationError);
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
    const result = await validateVoiceFile(createFakeMp3File(128));
    expect(result?.mime).toBe('audio/mpeg');
    expect(result?.bytes.byteLength).toBe(128);
  });

  it('허용 목록 외 audio/* MIME이나 매직 바이트 불일치를 거부한다', async () => {
    const badMime = new File([new Uint8Array(32)], 'v.flac', { type: 'audio/flac' });
    await expect(validateVoiceFile(badMime)).rejects.toThrow(UploadValidationError);

    const badMagic = new File([new Uint8Array(32)], 'fake.mp3', { type: 'audio/mpeg' });
    await expect(validateVoiceFile(badMagic)).rejects.toThrow(UploadValidationError);
  });

  it('1MB 초과 오디오 파일을 거부한다', async () => {
    const file = createFakeMp3File(BALANCE.upload.voiceMaxBytes + 1);
    await expect(validateVoiceFile(file)).rejects.toThrow(UploadValidationError);
  });
});
