import { describe, expect, it } from 'vitest';
import { getCenterSquareCrop } from './faceDetector.js';
import {
  HEIC_UNSUPPORTED_MESSAGE,
  convertHeicIfNeeded,
  imageLoadErrorMessage,
  isHeicFile,
} from './heicConverter.js';
import { validateRawImageFile } from './imageProcessor.js';
import { validateVoiceFileClient } from './audioValidator.js';

describe('media & P1 helpers', () => {
  it('HEIC 파일 여부를 MIME과 확장자로 판별한다', () => {
    expect(isHeicFile(new File(['a'], 'photo.heic', { type: '' }))).toBe(true);
    expect(isHeicFile(new File(['a'], 'photo.jpg', { type: 'image/heic' }))).toBe(true);
    expect(isHeicFile(new File(['a'], 'photo.png', { type: 'image/png' }))).toBe(false);
  });

  it('변환기가 없으면 HEIC를 그대로 넘겨 브라우저가 직접 읽게 한다 (Safari)', async () => {
    const heic = new File(['a'], 'photo.heic', { type: 'image/heic' });
    await expect(convertHeicIfNeeded(heic)).resolves.toBe(heic);
  });

  it('사진을 열지 못하면 HEIC는 형식 안내, 나머지는 일반 안내를 보인다', () => {
    expect(imageLoadErrorMessage(new File(['a'], 'photo.HEIC', { type: '' }))).toBe(
      HEIC_UNSUPPORTED_MESSAGE,
    );
    expect(imageLoadErrorMessage(new File(['a'], 'a.png', { type: 'image/png' }))).toBe(
      '이미지를 불러올 수 없습니다.',
    );
  });

  it('중앙 정사각형 크롭 좌표를 계산한다', () => {
    expect(getCenterSquareCrop(800, 600)).toEqual({
      x: 100,
      y: 0,
      width: 600,
      height: 600,
    });
  });

  it('원본 이미지 및 오디오 파일 형식을 검증한다', () => {
    expect(validateRawImageFile(new File(['a'], 'a.png', { type: 'image/png' }))).toBeNull();
    expect(validateRawImageFile(new File(['a'], 'a.txt', { type: 'text/plain' }))).not.toBeNull();
    expect(validateVoiceFileClient(new File(['a'], 'v.mp3', { type: 'audio/mpeg' }))).toBeNull();
    expect(validateVoiceFileClient(new File(['a'], 'v.txt', { type: 'text/plain' }))).not.toBeNull();
  });
});
