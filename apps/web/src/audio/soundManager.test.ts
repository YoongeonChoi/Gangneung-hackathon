import { describe, expect, it } from 'vitest';
import type {
  AudioBackend,
  PlayingSound,
  PlayOptions,
  SoundSource,
  SourceSpec,
} from './backend.js';
import { channelGain, type SettingsStorage } from './settings.js';
import {
  ASSET_SOUND_IDS,
  AUDIO_STORAGE_KEY,
  BGM_DUCK,
  BGM_FADE,
  DEFAULT_AUDIO_SETTINGS,
} from './soundConfig.js';
import { SoundManager, type CryPreparer } from './soundManager.js';

class FakeSound implements PlayingSound {
  readonly name: string;
  readonly rate: number;
  volume: number;
  readonly volumeLog: { volume: number; fadeMs: number | undefined }[] = [];
  stopped: { fadeMs: number | undefined } | null = null;
  private readonly endCallbacks: (() => void)[] = [];

  constructor(name: string, options: PlayOptions) {
    this.name = name;
    this.rate = options.rate;
    this.volume = options.volume;
  }

  setVolume(volume: number, fadeMs?: number): void {
    this.volume = volume;
    this.volumeLog.push({ volume, fadeMs });
  }

  stop(fadeMs?: number): void {
    this.stopped = { fadeMs };
  }

  onEnd(callback: () => void): void {
    this.endCallbacks.push(callback);
  }

  /** 끝까지 재생된 것처럼 */
  finish(): void {
    this.endCallbacks.forEach((callback) => callback());
  }
}

class FakeSource implements SoundSource {
  readonly spec: SourceSpec;
  readonly name: string;
  unloaded = false;

  constructor(
    spec: SourceSpec,
    private readonly backend: FakeBackend,
  ) {
    this.spec = spec;
    const first = spec.src[0] ?? '';
    this.name = first.startsWith('blob:') ? first : (first.split('/').pop()?.split('.')[0] ?? '');
  }

  play(options: PlayOptions): FakeSound {
    const sound = new FakeSound(this.name, options);
    this.backend.plays.push(sound);
    return sound;
  }

  unload(): void {
    this.unloaded = true;
  }
}

class FakeBackend implements AudioBackend {
  readonly sources: FakeSource[] = [];
  readonly plays: FakeSound[] = [];
  resumed = 0;

  createSource(spec: SourceSpec): FakeSource {
    const source = new FakeSource(spec, this);
    this.sources.push(source);
    return source;
  }

  resume(): void {
    this.resumed += 1;
  }

  played(name: string): FakeSound[] {
    return this.plays.filter((sound) => sound.name === name);
  }

  last(name: string): FakeSound {
    const sound = this.played(name).at(-1);
    if (!sound) throw new Error(`${name} 재생 없음`);
    return sound;
  }
}

function memoryStorage(initial: Record<string, string> = {}): SettingsStorage & {
  data: Record<string, string>;
} {
  const data = { ...initial };
  return {
    data,
    getItem: (key) => data[key] ?? null,
    setItem: (key, value) => {
      data[key] = value;
    },
  };
}

function setup(options: { prepareCry?: CryPreparer; storage?: SettingsStorage } = {}) {
  const backend = new FakeBackend();
  const revoked: string[] = [];
  const manager = new SoundManager({
    backend,
    storage: options.storage ?? memoryStorage(),
    prepareCry: options.prepareCry,
    revokeUrl: (url) => revoked.push(url),
  });
  return { backend, manager, revoked };
}

const SFX_GAIN = channelGain(DEFAULT_AUDIO_SETTINGS, 'sfx');
const BGM_GAIN = channelGain(DEFAULT_AUDIO_SETTINGS, 'bgm');

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('SoundManager 잠금 해제', () => {
  it('첫 입력 전에는 소리를 만들지도 내지도 않는다', () => {
    const { backend, manager } = setup();
    manager.startBgm();
    manager.playTouch('happy');
    manager.playAction('feed', 'happy', false);
    expect(backend.sources).toHaveLength(0);
    expect(backend.plays).toHaveLength(0);
    expect(manager.isBgmPlaying()).toBe(false);
  });

  it('잠금이 풀리면 에셋을 미리 불러오고 예약한 배경음악을 페이드인한다', () => {
    const { backend, manager } = setup();
    manager.startBgm();
    manager.unlock();
    manager.unlock();

    expect(backend.resumed).toBe(1);
    expect(backend.sources.map((s) => s.name)).toEqual([...ASSET_SOUND_IDS]);
    expect(backend.sources.find((s) => s.name === 'bgm-room')?.spec.loop).toBe(true);
    expect(backend.sources.find((s) => s.name === 'sfx-eat')?.spec.src).toEqual([
      '/assets/sfx/sfx-eat.ogg',
      '/assets/sfx/sfx-eat.mp3',
    ]);

    const bgm = backend.last('bgm-room');
    expect(bgm.volumeLog).toEqual([{ volume: BGM_GAIN, fadeMs: BGM_FADE.inMs }]);
  });

  it('잠금 전에 요청한 효과음은 풀린 뒤에 몰아서 나지 않는다', () => {
    const { backend, manager } = setup();
    manager.playSettle();
    manager.unlock();
    expect(backend.played('sfx-settle')).toHaveLength(0);
    manager.playSettle();
    expect(backend.played('sfx-settle')).toHaveLength(1);
  });
});

describe('SoundManager 상황별 재생', () => {
  it('행동 성공은 울음소리와 효과음을 같은 속도로', () => {
    const { backend, manager } = setup();
    manager.unlock();
    manager.playAction('feed', 'happy', false);
    expect(backend.last('sfx-cry-default')).toMatchObject({ rate: 1.15, volume: SFX_GAIN });
    expect(backend.last('sfx-eat')).toMatchObject({ rate: 1.15, volume: SFX_GAIN });

    manager.playAction('wash', 'annoyed', false);
    expect(backend.last('sfx-cry-default').rate).toBe(0.9);
    expect(backend.last('sfx-splash').rate).toBe(0.9);
  });

  it('거부는 울음소리만 0.8, 멘헤라 터치는 0.7·절반 음량', () => {
    const { backend, manager } = setup();
    manager.unlock();
    manager.playAction('play', 'angry', true);
    expect(backend.played('sfx-ball')).toHaveLength(0);
    expect(backend.last('sfx-cry-default').rate).toBe(0.8);

    manager.playTouch('broken');
    expect(backend.last('sfx-cry-default')).toMatchObject({ rate: 0.7, volume: SFX_GAIN * 0.5 });
  });

  it('울음소리는 하나만: 새 울음소리가 이전 것을 멈춘다', () => {
    const { backend, manager } = setup();
    manager.unlock();
    manager.playTouch('happy');
    const first = backend.last('sfx-cry-default');
    manager.playTouch('happy');
    expect(first.stopped).toEqual({ fadeMs: undefined });
    expect(backend.played('sfx-cry-default')).toHaveLength(2);
  });
});

describe('SoundManager 배경음악 덕킹', () => {
  it('울음소리가 나는 동안 40%로 낮추고 끝나면 되돌린다', () => {
    const { backend, manager } = setup();
    manager.startBgm();
    manager.unlock();
    const bgm = backend.last('bgm-room');

    manager.playTouch('happy');
    expect(bgm.volumeLog.at(-1)).toEqual({
      volume: BGM_GAIN * BGM_DUCK.ratio,
      fadeMs: BGM_DUCK.downMs,
    });

    // 울음소리를 이어서 바꿔도 중간에 올라갔다 내려가지 않는다
    const logLength = bgm.volumeLog.length;
    manager.playTouch('happy');
    expect(
      bgm.volumeLog.slice(logLength).every((v) => v.volume === BGM_GAIN * BGM_DUCK.ratio),
    ).toBe(true);

    backend.last('sfx-cry-default').finish();
    expect(bgm.volumeLog.at(-1)).toEqual({ volume: BGM_GAIN, fadeMs: BGM_DUCK.upMs });
  });

  it('효과음만으로는 낮추지 않는다', () => {
    const { backend, manager } = setup();
    manager.startBgm();
    manager.unlock();
    const bgm = backend.last('bgm-room');
    manager.playSettle();
    expect(bgm.volumeLog).toHaveLength(1);
  });

  it('탭이 숨으면 바로 멈추고, 돌아오면 다시 튼다', () => {
    const { backend, manager } = setup();
    manager.startBgm();
    manager.unlock();
    const first = backend.last('bgm-room');
    manager.setHidden(true);
    expect(first.stopped).toEqual({ fadeMs: 0 });
    manager.setHidden(false);
    expect(backend.played('bgm-room')).toHaveLength(2);
  });
});

describe('SoundManager 떠남 엔딩', () => {
  it('배경음악을 멈추고 울음소리를 0.75로 한 번 낸다. 정리하면 울음을 멈추고 배경음악을 다시 튼다', () => {
    const { backend, manager } = setup();
    manager.startBgm();
    manager.unlock();
    const bgm = backend.last('bgm-room');

    const cleanup = manager.playLeaveEnding();
    expect(bgm.stopped).toEqual({ fadeMs: BGM_FADE.outMs });
    expect(manager.isBgmPlaying()).toBe(false);
    const cry = backend.last('sfx-cry-default');
    expect(cry.rate).toBe(0.75);

    // 울음이 끝나도 정적 유지
    cry.finish();
    expect(manager.isBgmPlaying()).toBe(false);

    cleanup();
    expect(manager.isBgmPlaying()).toBe(true);
    expect(backend.played('bgm-room')).toHaveLength(2);
  });
});

describe('SoundManager 음량 설정', () => {
  it('저장된 설정으로 시작하고, 바꾸면 저장·알림·재생 중인 소리에 반영한다', () => {
    const storage = memoryStorage({
      [AUDIO_STORAGE_KEY]: JSON.stringify({ muted: false, master: 1, bgm: 0.5, sfx: 1 }),
    });
    const { backend, manager } = setup({ storage });
    let notified = 0;
    const unsubscribe = manager.subscribe(() => {
      notified += 1;
    });
    manager.startBgm();
    manager.unlock();
    expect(manager.isUnlocked()).toBe(true);
    expect(notified).toBe(1);
    manager.playSettle();
    const bgm = backend.last('bgm-room');
    const settle = backend.last('sfx-settle');
    expect(settle.volume).toBe(1);

    manager.toggleMute();
    expect(manager.getSettings().muted).toBe(true);
    expect(JSON.parse(storage.data[AUDIO_STORAGE_KEY] ?? '{}').muted).toBe(true);
    expect(settle.volume).toBe(0);
    expect(bgm.volume).toBe(0);

    manager.updateSettings({ muted: false, sfx: 0.5 });
    expect(settle.volume).toBe(0.25);
    expect(bgm.volume).toBe(0.25);

    // 같은 값이면 알리지 않는다
    manager.updateSettings({ sfx: 0.5 });
    expect(notified).toBe(3);

    // 끝난 소리는 더 건드리지 않는다
    settle.finish();
    const before = settle.volumeLog.length;
    manager.updateSettings({ sfx: 1 });
    expect(settle.volumeLog).toHaveLength(before);
    unsubscribe();
  });

  it('설정을 바꿔도 getSettings는 바뀔 때만 새 객체를 준다 (useSyncExternalStore)', () => {
    const { manager } = setup();
    const first = manager.getSettings();
    expect(manager.getSettings()).toBe(first);
    manager.updateSettings({ bgm: 0.1 });
    expect(manager.getSettings()).not.toBe(first);
  });
});

describe('SoundManager 친구 울음소리', () => {
  it('준비한 울음소리를 기본 울음소리 대신 쓰고, 없으면 기본으로 돌아간다', async () => {
    const { backend, manager, revoked } = setup({
      prepareCry: async () => 'blob:cry-1',
    });
    manager.unlock();
    await manager.setPetCry('https://api.example/pets/p1/voice');
    expect(manager.usesPetCry()).toBe(true);

    manager.playAction('feed', 'happy', false);
    const petCry = backend.last('blob:cry-1');
    expect(petCry.rate).toBe(1.15);
    expect(backend.sources.find((s) => s.name === 'blob:cry-1')?.spec.format).toEqual(['wav']);
    expect(backend.played('sfx-cry-default')).toHaveLength(0);

    await manager.setPetCry(null);
    expect(petCry.stopped).not.toBeNull();
    expect(backend.sources.find((s) => s.name === 'blob:cry-1')?.unloaded).toBe(true);
    expect(revoked).toEqual(['blob:cry-1']);
    manager.playTouch('happy');
    expect(backend.played('sfx-cry-default')).toHaveLength(1);
  });

  it('늦게 끝난 이전 요청은 버리고 주소를 해제한다', async () => {
    const slow = deferred<string>();
    const fast = deferred<string>();
    const queue = [slow, fast];
    const { manager, revoked } = setup({
      prepareCry: () => queue.shift()?.promise ?? Promise.reject(new Error('no')),
    });
    const first = manager.setPetCry('a');
    const second = manager.setPetCry('b');
    fast.resolve('blob:b');
    await second;
    slow.resolve('blob:a');
    await first;
    expect(revoked).toEqual(['blob:a']);
    expect(manager.usesPetCry()).toBe(true);
  });

  it('같은 원본을 다시 넘기면 다시 불러오지 않는다', async () => {
    let calls = 0;
    const { manager } = setup({
      prepareCry: async () => {
        calls += 1;
        return `blob:${calls}`;
      },
    });
    await manager.setPetCry('a');
    await manager.setPetCry('a');
    expect(calls).toBe(1);
  });

  it('불러오지 못하거나 재생할 수 없으면 기본 울음소리', async () => {
    const { backend, manager } = setup({
      prepareCry: async (source) => {
        if (source === 'bad') throw new Error('decode');
        return 'blob:ok';
      },
    });
    manager.unlock();
    await manager.setPetCry('bad');
    expect(manager.usesPetCry()).toBe(false);

    await manager.setPetCry('good');
    manager.playTouch('happy');
    backend.sources.find((s) => s.name === 'blob:ok')?.spec.onLoadError?.();
    expect(manager.usesPetCry()).toBe(false);
    manager.playTouch('happy');
    expect(backend.played('sfx-cry-default')).toHaveLength(1);
  });

  it('dispose는 모든 소리를 풀고 이후 요청을 무시한다', async () => {
    const { backend, manager, revoked } = setup({ prepareCry: async () => 'blob:x' });
    manager.unlock();
    await manager.setPetCry('a');
    manager.playTouch('happy');
    manager.dispose();
    expect(backend.sources.every((s) => s.unloaded)).toBe(true);
    expect(revoked).toEqual(['blob:x']);
    manager.playTouch('happy');
    expect(backend.plays).toHaveLength(1);
  });
});
