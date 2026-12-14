/**
 * 효과음·기본 울음소리·배경음악을 코드로 합성해 public/assets/sfx/에 OGG + MP3로 쓴다.
 * 모두 이 스크립트로 만든 자체 제작 소리다 (ASSETS.md).
 *
 * 실행: pnpm --filter @grooming/web sounds   (Node 22.6+, ffmpeg 필요)
 * 시드가 고정돼 있어 다시 실행해도 같은 소리가 나온다.
 */
import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import {
  applyGain,
  encodeWav,
  gatedRms,
  normalizationGain,
  peakOf,
} from '../src/audio/loudness.ts';

const SR = 44100;
/** 음 끝을 이만큼 줄여 잘리는 딸깍 소리를 없앤다 */
const TAIL_FADE_SEC = 0.005;
const OUT_DIR = join(import.meta.dirname, '..', 'public', 'assets', 'sfx');

// ── 기본 도구 ──

type Wave = 'sine' | 'triangle' | 'square' | 'saw';
type Curve = (t: number) => number;

function seeded(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function oscillator(wave: Wave, phase: number): number {
  const p = phase - Math.floor(phase);
  switch (wave) {
    case 'sine':
      return Math.sin(2 * Math.PI * p);
    case 'triangle':
      return 1 - 4 * Math.abs(p - 0.5);
    case 'square':
      return p < 0.5 ? 1 : -1;
    case 'saw':
      return 2 * p - 1;
  }
}

/** 짧은 타격음 엔벨로프: attack초 동안 올라가고 decay초 시간상수로 줄어든다 */
function perc(attack: number, decay: number): Curve {
  return (t) => (t < attack ? t / attack : Math.exp(-(t - attack) / decay));
}

/** 부드럽게 켜졌다 꺼지는 엔벨로프 */
function swell(dur: number, attack: number, release: number): Curve {
  return (t) => Math.min(1, t / attack, Math.max(0, (dur - t) / release));
}

function tailFade(i: number, length: number): number {
  return Math.min(1, (length - i) / (TAIL_FADE_SEC * SR));
}

function midiToHz(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

class Track {
  readonly data: Float32Array;
  constructor(seconds: number) {
    this.data = new Float32Array(Math.round(seconds * SR));
  }

  tone(opts: {
    at: number;
    dur: number;
    freq: number | Curve;
    wave?: Wave;
    amp?: number;
    env?: Curve;
    harmonics?: readonly number[];
  }): this {
    const { at, dur, wave = 'sine', amp = 1, env = () => 1, harmonics = [1] } = opts;
    const freq = typeof opts.freq === 'number' ? () => opts.freq as number : opts.freq;
    const start = Math.round(at * SR);
    const length = Math.round(dur * SR);
    let phase = 0;
    for (let i = 0; i < length && start + i < this.data.length; i += 1) {
      const t = i / SR;
      phase += freq(t) / SR;
      let v = 0;
      harmonics.forEach((weight, h) => {
        v += weight * oscillator(wave, phase * (h + 1));
      });
      this.data[start + i] = (this.data[start + i] ?? 0) + v * amp * env(t) * tailFade(i, length);
    }
    return this;
  }

  noise(opts: {
    at: number;
    dur: number;
    amp?: number;
    env?: Curve;
    filter?: (x: number) => number;
    seed: number;
  }): this {
    const { at, dur, amp = 1, env = () => 1, filter = (x) => x } = opts;
    const rand = seeded(opts.seed);
    const start = Math.round(at * SR);
    const length = Math.round(dur * SR);
    for (let i = 0; i < length && start + i < this.data.length; i += 1) {
      const v = filter(rand() * 2 - 1);
      this.data[start + i] =
        (this.data[start + i] ?? 0) + v * amp * env(i / SR) * tailFade(i, length);
    }
    return this;
  }

  /** 트랙 전체를 필터에 통과시킨다 */
  filter(process: (x: number) => number): this {
    for (let i = 0; i < this.data.length; i += 1) this.data[i] = process(this.data[i] ?? 0);
    return this;
  }
}

/** RBJ biquad 필터 */
function biquad(type: 'lowpass' | 'highpass' | 'bandpass', freq: number, q: number) {
  const w = (2 * Math.PI * freq) / SR;
  const alpha = Math.sin(w) / (2 * q);
  const cos = Math.cos(w);
  let b0: number;
  let b1: number;
  let b2: number;
  if (type === 'lowpass') {
    b0 = (1 - cos) / 2;
    b1 = 1 - cos;
    b2 = (1 - cos) / 2;
  } else if (type === 'highpass') {
    b0 = (1 + cos) / 2;
    b1 = -(1 + cos);
    b2 = (1 + cos) / 2;
  } else {
    b0 = alpha;
    b1 = 0;
    b2 = -alpha;
  }
  const a0 = 1 + alpha;
  const a1 = -2 * cos;
  const a2 = 1 - alpha;
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  return (x: number): number => {
    const y = (b0 * x + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2) / a0;
    x2 = x1;
    x1 = x;
    y2 = y1;
    y1 = y;
    return y;
  };
}

// ── 효과음 ──

function eat(): Track {
  const track = new Track(0.75);
  [0, 0.22, 0.44].forEach((at, i) => {
    track
      .noise({
        at,
        dur: 0.15,
        amp: 0.8,
        env: perc(0.003, 0.04),
        filter: biquad('lowpass', 1400, 0.8),
        seed: 11 + i,
      })
      .tone({ at, dur: 0.2, freq: (t) => 170 - t * 250, amp: 0.6, env: perc(0.004, 0.06) });
  });
  return track;
}

function snack(): Track {
  return new Track(0.6)
    .noise({
      at: 0,
      dur: 0.05,
      amp: 0.5,
      env: perc(0.002, 0.012),
      filter: biquad('highpass', 2500, 0.7),
      seed: 21,
    })
    .noise({
      at: 0.04,
      dur: 0.05,
      amp: 0.4,
      env: perc(0.002, 0.012),
      filter: biquad('highpass', 3000, 0.7),
      seed: 22,
    })
    .tone({
      at: 0.06,
      dur: 0.35,
      freq: midiToHz(88),
      amp: 0.5,
      env: perc(0.004, 0.09),
      harmonics: [1, 0.3],
    })
    .tone({
      at: 0.17,
      dur: 0.4,
      freq: midiToHz(93),
      amp: 0.5,
      env: perc(0.004, 0.11),
      harmonics: [1, 0.3],
    });
}

function ball(): Track {
  const track = new Track(0.95);
  const boing: Curve = (t) =>
    (t < 0.04 ? 260 + (t / 0.04) * 300 : 560 * Math.exp(-(t - 0.04) * 4.5) + 200) *
    (1 + 0.04 * Math.sin(2 * Math.PI * 16 * t));
  [
    { at: 0, dur: 0.4, amp: 0.7 },
    { at: 0.45, dur: 0.35, amp: 0.45 },
  ].forEach(({ at, dur, amp }, i) => {
    track
      .noise({
        at,
        dur: 0.06,
        amp: amp * 0.8,
        env: perc(0.002, 0.015),
        filter: biquad('lowpass', 500, 0.9),
        seed: 31 + i,
      })
      .tone({ at, dur, freq: boing, wave: 'triangle', amp, env: perc(0.005, dur / 3) });
  });
  return track;
}

function splash(): Track {
  const track = new Track(1.0)
    .noise({
      at: 0,
      dur: 0.6,
      amp: 0.9,
      env: perc(0.005, 0.12),
      filter: biquad('bandpass', 1800, 0.6),
      seed: 41,
    })
    .noise({
      at: 0.04,
      dur: 0.9,
      amp: 0.35,
      env: perc(0.02, 0.25),
      filter: biquad('lowpass', 3200, 0.7),
      seed: 42,
    });
  const rand = seeded(43);
  for (let i = 0; i < 7; i += 1) {
    const at = 0.08 + rand() * 0.6;
    const base = 450 + rand() * 500;
    track.tone({ at, dur: 0.06, freq: (t) => base + t * 9000, amp: 0.22, env: perc(0.004, 0.02) });
  }
  return track;
}

function snore(): Track {
  const track = new Track(1.9);
  const inhale = swell(0.85, 0.3, 0.25);
  track
    .noise({
      at: 0.05,
      dur: 0.85,
      amp: 0.7,
      env: inhale,
      filter: biquad('lowpass', 380, 0.9),
      seed: 51,
    })
    .tone({
      at: 0.05,
      dur: 0.85,
      freq: 72,
      wave: 'saw',
      amp: 0.35,
      env: (t) => inhale(t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 28 * t)),
    });
  const exhale = swell(0.75, 0.1, 0.45);
  track
    .noise({
      at: 1.05,
      dur: 0.75,
      amp: 0.4,
      env: exhale,
      filter: biquad('bandpass', 900, 0.8),
      seed: 52,
    })
    .tone({ at: 1.05, dur: 0.75, freq: (t) => 640 - t * 120, amp: 0.08, env: exhale });
  return track.filter(biquad('lowpass', 2500, 0.7));
}

/** 정산: 내려가는 종소리 세 개 */
function settle(): Track {
  const track = new Track(1.5);
  [79, 76, 72].forEach((midi, i) => {
    const f = midiToHz(midi);
    track
      .tone({ at: i * 0.18, dur: 1.1, freq: f, amp: 0.5, env: perc(0.005, 0.35) })
      .tone({ at: i * 0.18, dur: 0.6, freq: f * 2.76, amp: 0.12, env: perc(0.003, 0.12) });
  });
  return track;
}

function eventGood(): Track {
  const track = new Track(0.9);
  [72, 76, 79, 84].forEach((midi, i) => {
    const last = i === 3;
    track.tone({
      at: i * 0.09,
      dur: last ? 0.55 : 0.3,
      freq: midiToHz(midi),
      wave: 'triangle',
      amp: 0.5,
      env: perc(0.004, last ? 0.2 : 0.08),
    });
  });
  return track;
}

function eventBad(): Track {
  const track = new Track(1.1);
  [67, 66, 65].forEach((midi, i) => {
    const last = i === 2;
    const f = midiToHz(midi);
    const dur = last ? 0.55 : 0.2;
    track.tone({
      at: i * 0.22,
      dur,
      freq: (t) =>
        f * (1 - (last ? t * 0.06 : 0)) * (1 + (last ? 0.012 * Math.sin(2 * Math.PI * 6 * t) : 0)),
      wave: 'square',
      amp: 0.25,
      env: swell(dur, 0.01, last ? 0.3 : 0.06),
    });
  });
  return track.filter(biquad('lowpass', 1400, 0.7));
}

/** 기본 울음소리: 짧게 올라갔다 내려오는 두 음절 ("뀨우") */
function cryDefault(): Track {
  const syllable = (at: number, dur: number, from: number, peakHz: number, to: number) => {
    const contour: Curve = (t) => {
      const p = t / dur;
      const base =
        p < 0.3 ? from + (peakHz - from) * (p / 0.3) : peakHz + (to - peakHz) * ((p - 0.3) / 0.7);
      return base * (1 + 0.03 * Math.sin(2 * Math.PI * 7 * t));
    };
    return {
      at,
      dur,
      freq: contour,
      wave: 'saw' as const,
      amp: 0.6,
      env: swell(dur, 0.03, dur * 0.4),
    };
  };
  const source = new Track(0.95)
    .tone(syllable(0, 0.34, 520, 780, 600))
    .tone(syllable(0.4, 0.5, 600, 680, 430));
  const f1 = biquad('bandpass', 950, 2.5);
  const f2 = biquad('bandpass', 2300, 3.5);
  return source.filter((x) => f1(x) * 1.0 + f2(x) * 0.5);
}

// ── 배경음악: 96 BPM, 8마디, 끊김 없이 반복 ──

function bgmRoom(): Track {
  const bpm = 96;
  const beat = 60 / bpm;
  const bars = 8;
  const loopSec = bars * 4 * beat;
  const tail = 2;
  const track = new Track(loopSec + tail);

  // C - Am - F - G 진행, 2마디씩
  const chords = [
    [48, 64, 67, 72],
    [45, 64, 69, 72],
    [41, 65, 69, 72],
    [43, 62, 67, 71],
  ] as const;
  const pentatonic = [72, 74, 76, 79, 81, 84];
  const rhythm = [1, 0.5, 0.5, 1, 1];
  const rand = seeded(2026);

  for (let bar = 0; bar < bars; bar += 1) {
    const chord = chords[Math.floor(bar / 2)] ?? chords[0];
    const barAt = bar * 4 * beat;
    const [root, ...tones] = chord;
    // 베이스: 1·3박
    for (const b of [0, 2]) {
      track.tone({
        at: barAt + b * beat,
        dur: beat * 1.8,
        freq: midiToHz(root),
        wave: 'triangle',
        amp: 0.28,
        env: perc(0.01, 0.45),
      });
    }
    // 오르골 멜로디: 화음 구성음 위주로 펜타토닉에서 고른다
    let pos = 0;
    for (const len of rhythm) {
      const pool = rand() < 0.7 ? tones : pentatonic;
      const midi = pool[Math.floor(rand() * pool.length)] ?? 72;
      if (!(bar % 2 === 1 && pos >= 3 && rand() < 0.5)) {
        track.tone({
          at: barAt + pos * beat,
          dur: 1.4,
          freq: midiToHz(midi),
          amp: 0.32,
          env: perc(0.004, 0.45),
          harmonics: [1, 0.45, 0.15],
        });
      }
      pos += len;
    }
  }

  // 꼬리를 앞으로 겹쳐 반복 지점에서 끊기지 않게 한다
  const loopLength = Math.round(loopSec * SR);
  const loop = new Track(loopSec);
  loop.data.set(track.data.subarray(0, loopLength));
  for (let i = loopLength; i < track.data.length; i += 1) {
    const j = i - loopLength;
    loop.data[j] = (loop.data[j] ?? 0) + (track.data[i] ?? 0);
  }
  // 필터 상태를 한 바퀴 미리 돌려 반복 지점의 첫 샘플도 이어지게 한다
  const lowpass = biquad('lowpass', 5000, 0.7);
  loop.data.forEach((x) => lowpass(x));
  return loop.filter(lowpass);
}

// ── 출력 ──

const SOUNDS: { name: string; make: () => Track; mp3Bitrate: string; oggQuality: string }[] = [
  { name: 'sfx-eat', make: eat, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'sfx-snack', make: snack, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'sfx-ball', make: ball, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'sfx-splash', make: splash, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'sfx-snore', make: snore, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'sfx-settle', make: settle, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'sfx-event-good', make: eventGood, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'sfx-event-bad', make: eventBad, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'sfx-cry-default', make: cryDefault, mp3Bitrate: '96k', oggQuality: '4' },
  { name: 'bgm-room', make: bgmRoom, mp3Bitrate: '64k', oggQuality: '2' },
];

function encode(wavPath: string, outPath: string, codecArgs: string[]): void {
  execFileSync(
    'ffmpeg',
    [
      '-y',
      '-loglevel',
      'error',
      '-i',
      wavPath,
      '-map_metadata',
      '-1',
      '-fflags',
      '+bitexact',
      ...codecArgs,
      outPath,
    ],
    { stdio: 'inherit' },
  );
}

mkdirSync(OUT_DIR, { recursive: true });
const work = mkdtempSync(join(tmpdir(), 'go-sounds-'));
try {
  for (const sound of SOUNDS) {
    const raw = sound.make().data;
    const samples = applyGain(raw, normalizationGain(raw, SR));
    const wavPath = join(work, `${sound.name}.wav`);
    writeFileSync(wavPath, encodeWav(samples, SR));

    const ogg = join(OUT_DIR, `${sound.name}.ogg`);
    const mp3 = join(OUT_DIR, `${sound.name}.mp3`);
    encode(wavPath, ogg, ['-c:a', 'libvorbis', '-q:a', sound.oggQuality]);
    encode(wavPath, mp3, ['-c:a', 'libmp3lame', '-b:a', sound.mp3Bitrate]);

    const db = (v: number) => (20 * Math.log10(v)).toFixed(1);
    console.log(
      [
        sound.name.padEnd(16),
        `${(samples.length / SR).toFixed(2)}s`,
        `rms ${db(gatedRms(samples, SR))}dB`,
        `peak ${db(peakOf(samples))}dB`,
        `ogg ${(statSync(ogg).size / 1024).toFixed(1)}KB`,
        `mp3 ${(statSync(mp3).size / 1024).toFixed(1)}KB`,
      ].join('  '),
    );
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
