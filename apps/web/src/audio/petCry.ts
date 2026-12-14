import { applyGain, downmixToMono, encodeWav, normalizationGain, trimSilence } from './loudness.js';

/** 효과음 에셋과 같은 샘플레이트로 맞춘다 */
const CRY_SAMPLE_RATE = 44100;

async function readSource(source: Blob | string): Promise<ArrayBuffer> {
  if (typeof source !== 'string') return source.arrayBuffer();
  const res = await fetch(source);
  if (!res.ok) throw new Error(`울음소리를 불러오지 못했습니다 (${res.status})`);
  return res.arrayBuffer();
}

/**
 * 친구 울음소리를 효과음과 같은 크기로 맞춰 WAV Blob 주소를 만든다.
 * 앞뒤 무음을 잘라 누르자마자 소리가 나게 한다. 다 쓴 주소는 URL.revokeObjectURL로 해제한다.
 * 개인정보이므로 내용·파일 이름을 기록하지 않는다.
 */
export async function prepareCryUrl(source: Blob | string): Promise<string> {
  const data = await readSource(source);
  // OfflineAudioContext는 자동 재생 제한을 받지 않아 잠금 해제 전에도 디코딩할 수 있다
  const ctx = new OfflineAudioContext(1, 1, CRY_SAMPLE_RATE);
  const buffer = await ctx.decodeAudioData(data);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) =>
    buffer.getChannelData(i),
  );
  const mono = trimSilence(downmixToMono(channels), buffer.sampleRate);
  const normalized = applyGain(mono, normalizationGain(mono, buffer.sampleRate));
  const wav = encodeWav(normalized, buffer.sampleRate);
  return URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
}
