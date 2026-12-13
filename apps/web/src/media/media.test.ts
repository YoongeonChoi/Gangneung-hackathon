import { describe, expect, it } from 'vitest';
import { getCenterSquareCrop } from './faceDetector.js';
import { isHeicFile } from './heicConverter.js';
import { validateRawImageFile } from './imageProcessor.js';
import { validateVoiceFileClient } from './audioValidator.js';

describe('media & P1 helpers', () => {
  it('HEIC 파일 여부를 MIME과 확장자로 판별한다', () => {
    expect(isHeicFile(new File(['a'], 'photo.heic', { type: '' }))).toBe(true);
    expect(isHeicFile(new File(['a'], 'photo.jpg', { type: 'image/heic' }))).toBe(true);
    expect(isHeicFile(new File(['a'], 'photo.png', { type: 'image/png' }))).toBe(false);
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
