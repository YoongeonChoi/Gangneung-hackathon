import { describe, expect, it } from 'vitest';
import {
  LOUDNESS,
  applyGain,
  dbToGain,
  downmixToMono,
  encodeWav,
  gatedRms,
  normalizationGain,
  peakOf,
  trimSilence,
} from './loudness.js';

const SR = 8000;

function sine(amplitude: number, seconds: number, freq = 440): Float32Array {
  const out = new Float32Array(Math.round(SR * seconds));
  return out.map((_, i) => amplitude * Math.sin((2 * Math.PI * freq * i) / SR));
}

function concat(...parts: Float32Array[]): Float32Array {
  const out = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

function toDb(gain: number): number {
  return 20 * Math.log10(gain);
}

describe('gatedRms', () => {
  it('사인파 RMS는 진폭/√2이고, 앞뒤 무음은 계산에서 빠진다', () => {
    const tone = sine(0.5, 0.5);
    expect(gatedRms(tone, SR)).toBeCloseTo(0.5 / Math.SQRT2, 2);
    const padded = concat(new Float32Array(SR), tone, new Float32Array(SR));
    expect(gatedRms(padded, SR)).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(gatedRms(new Float32Array(SR), SR)).toBe(0);
  });
});

describe('normalizationGain', () => {
  it('작은 소리는 키우고 큰 소리는 줄여 목표 크기에 맞춘다', () => {
    for (const amplitude of [0.05, 0.2, 0.9]) {
      const tone = sine(amplitude, 0.5);
      const out = applyGain(tone, normalizationGain(tone, SR));
      expect(toDb(gatedRms(out, SR))).toBeCloseTo(LOUDNESS.targetDb, 0);
    }
  });

  it('피크가 한도를 넘지 않도록 덜 키운다', () => {
    // 한 번 튀는 큰 소리 + 작은 소리: 목표까지 키우면 피크가 넘친다
    const spiky = concat(sine(0.02, 0.5), sine(0.8, 0.01));
    const gain = normalizationGain(spiky, SR);
    expect(peakOf(applyGain(spiky, gain))).toBeLessThanOrEqual(
      dbToGain(LOUDNESS.peakCeilingDb) + 1e-6,
    );
  });

  it('아주 작은 녹음은 최대 증폭까지만 키우고, 무음은 그대로 둔다', () => {
    const faint = sine(0.0001, 0.5);
    expect(normalizationGain(faint, SR)).toBe(1);
    const quiet = sine(0.008, 0.5);
    expect(normalizationGain(quiet, SR)).toBeCloseTo(dbToGain(LOUDNESS.maxBoostDb));
  });
});

describe('trimSilence', () => {
  it('게이트보다 조용한 앞뒤를 자르고 여유만 남긴다', () => {
    const tone = sine(0.5, 0.2);
    const padded = concat(new Float32Array(SR), tone, new Float32Array(SR / 2));
    const trimmed = trimSilence(padded, SR);
    const before = Math.round(LOUDNESS.trimPadSec.before * SR);
    const after = Math.round(LOUDNESS.trimPadSec.after * SR);
    // 사인파는 0에서 시작하므로 첫 샘플(0)은 게이트 아래다
    expect(trimmed.length).toBeLessThanOrEqual(tone.length + before + after);
    expect(trimmed.length).toBeGreaterThan(tone.length - 2);
    expect(peakOf(trimmed)).toBeCloseTo(peakOf(tone), 5);
  });

  it('전부 무음이면 그대로 돌려준다', () => {
    const silence = new Float32Array(100);
    expect(trimSilence(silence, SR)).toBe(silence);
  });
});

describe('downmixToMono / encodeWav', () => {
  it('채널 평균으로 모노를 만든다', () => {
    const mono = downmixToMono([new Float32Array([1, 0, -1]), new Float32Array([0, 0, 1])]);
    expect(Array.from(mono)).toEqual([0.5, 0, 0]);
    expect(downmixToMono([])).toHaveLength(0);
  });

  it('16비트 모노 WAV 헤더와 샘플을 쓴다', () => {
    const wav = encodeWav(new Float32Array([0, 1, -1, 2]), 22050);
    const view = new DataView(wav.buffer);
    const text = (o: number, n: number) => String.fromCharCode(...wav.slice(o, o + n));
    expect(text(0, 4)).toBe('RIFF');
    expect(text(8, 4)).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(1);
    expect(view.getUint32(24, true)).toBe(22050);
    expect(view.getUint32(40, true)).toBe(8);
    expect(wav.length).toBe(44 + 8);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(0x7fff);
    expect(view.getInt16(48, true)).toBe(-0x7fff);
    expect(view.getInt16(50, true)).toBe(0x7fff);
  });
});
