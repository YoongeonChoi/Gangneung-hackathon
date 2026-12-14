/**
 * 소리 크기 맞추기. 효과음 에셋 생성(scripts/generate-sounds.ts)과
 * 친구 울음소리 정규화가 같은 기준을 쓴다. DOM 없이 동작하는 순수 함수만 둔다.
 */

/** dBFS → 선형 진폭 */
export function dbToGain(db: number): number {
  return 10 ** (db / 20);
}

export const LOUDNESS = {
  /** 목표 크기 (게이트를 넘는 구간의 RMS) */
  targetDb: -20,
  /** 최대 피크. 정규화로 키워도 이 값을 넘지 않는다 */
  peakCeilingDb: -1,
  /** 이보다 조용한 10ms 구간(앞뒤 무음 등)은 크기 계산에서 뺀다 */
  gateDb: -45,
  /** 너무 작은 녹음을 잡음까지 키우지 않도록 최대 증폭을 제한 */
  maxBoostDb: 18,
  blockSec: 0.01,
  /** 앞뒤 무음을 자를 때 소리 앞뒤에 남기는 여유 */
  trimPadSec: { before: 0.005, after: 0.03 },
} as const;

/** 여러 채널을 평균 내 모노로 */
export function downmixToMono(channels: readonly Float32Array[]): Float32Array {
  const first = channels[0];
  if (!first) return new Float32Array(0);
  if (channels.length === 1) return first;
  const out = new Float32Array(first.length);
  for (const channel of channels) {
    for (let i = 0; i < out.length; i += 1)
      out[i] = (out[i] ?? 0) + (channel[i] ?? 0) / channels.length;
  }
  return out;
}

export function peakOf(samples: Float32Array): number {
  let peak = 0;
  for (const s of samples) peak = Math.max(peak, Math.abs(s));
  return peak;
}

/** 조용한 구간을 뺀 RMS. 전부 무음이면 0 */
export function gatedRms(samples: Float32Array, sampleRate: number): number {
  const blockSize = Math.max(1, Math.round(sampleRate * LOUDNESS.blockSec));
  const gate = dbToGain(LOUDNESS.gateDb);
  let power = 0;
  let blocks = 0;
  for (let start = 0; start < samples.length; start += blockSize) {
    const end = Math.min(samples.length, start + blockSize);
    let sum = 0;
    for (let i = start; i < end; i += 1) {
      const s = samples[i] ?? 0;
      sum += s * s;
    }
    const blockPower = sum / (end - start);
    if (Math.sqrt(blockPower) >= gate) {
      power += blockPower;
      blocks += 1;
    }
  }
  return blocks === 0 ? 0 : Math.sqrt(power / blocks);
}

/** 목표 크기로 맞추는 배율. 피크 한도와 최대 증폭을 넘지 않는다. 무음이면 1 */
export function normalizationGain(samples: Float32Array, sampleRate: number): number {
  const rms = gatedRms(samples, sampleRate);
  if (rms === 0) return 1;
  const toTarget = dbToGain(LOUDNESS.targetDb) / rms;
  const peakLimit = dbToGain(LOUDNESS.peakCeilingDb) / peakOf(samples);
  return Math.min(toTarget, peakLimit, dbToGain(LOUDNESS.maxBoostDb));
}

export function applyGain(samples: Float32Array, gain: number): Float32Array {
  return samples.map((s) => s * gain);
}

/** 게이트보다 조용한 앞뒤 구간을 잘라, 누르자마자 소리가 나게 한다. 전부 무음이면 그대로 */
export function trimSilence(samples: Float32Array, sampleRate: number): Float32Array {
  const gate = dbToGain(LOUDNESS.gateDb);
  const first = samples.findIndex((s) => Math.abs(s) >= gate);
  if (first < 0) return samples;
  let last = samples.length - 1;
  while (Math.abs(samples[last] ?? 0) < gate) last -= 1;
  const start = Math.max(0, first - Math.round(LOUDNESS.trimPadSec.before * sampleRate));
  const end = Math.min(
    samples.length,
    last + 1 + Math.round(LOUDNESS.trimPadSec.after * sampleRate),
  );
  return samples.subarray(start, end);
}

const WAV_HEADER_BYTES = 44;
const PCM_MAX = 0x7fff;

/** 모노 16비트 PCM WAV로 인코딩 */
export function encodeWav(samples: Float32Array, sampleRate: number): Uint8Array<ArrayBuffer> {
  const dataBytes = samples.length * 2;
  const bytes = new Uint8Array(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(bytes.buffer);
  const ascii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };

  ascii(0, 'RIFF');
  view.setUint32(4, WAV_HEADER_BYTES - 8 + dataBytes, true);
  ascii(8, 'WAVE');
  ascii(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt 청크 크기
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // 모노
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // 초당 바이트
  view.setUint16(32, 2, true); // 블록 정렬
  view.setUint16(34, 16, true); // 비트 수
  ascii(36, 'data');
  view.setUint32(40, dataBytes, true);

  samples.forEach((s, i) => {
    const clamped = Math.max(-1, Math.min(1, s));
    view.setInt16(WAV_HEADER_BYTES + i * 2, Math.round(clamped * PCM_MAX), true);
  });
  return bytes;
}
