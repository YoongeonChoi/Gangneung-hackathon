import type { ActionType, AudioSettings, Mood } from '@grooming/shared';
import type { AudioBackend, PlayingSound, SoundSource } from './backend.js';
import {
  channelGain,
  mergeAudioSettings,
  readAudioSettings,
  writeAudioSettings,
  type AudioChannel,
  type SettingsStorage,
} from './settings.js';
import {
  planAction,
  planEvent,
  planLeaveEnding,
  planSettle,
  planTouch,
  type CryCue,
  type SfxCue,
  type SoundCue,
} from './situations.js';
import {
  ASSET_SOUND_IDS,
  BGM_DUCK,
  BGM_FADE,
  BGM_ID,
  DEFAULT_CRY_ID,
  assetSources,
  type AssetSoundId,
} from './soundConfig.js';

/** 친구 울음소리 원본(업로드한 파일 또는 서버 주소) → 크기를 맞춘 재생용 주소 */
export type CryPreparer = (source: Blob | string) => Promise<string>;

export interface SoundManagerOptions {
  backend: AudioBackend;
  storage?: SettingsStorage | null;
  prepareCry?: CryPreparer;
  /** prepareCry가 만든 주소를 다 쓴 뒤 해제 (URL.revokeObjectURL) */
  revokeUrl?: (url: string) => void;
  assetBase?: string;
}

interface ActiveSound {
  sound: PlayingSound;
  channel: AudioChannel;
  /** 채널 음량을 곱하기 전 배율 */
  volume: number;
}

/**
 * 게임 소리 전체를 맡는다 (DESIGN.md 6장).
 * - 첫 사용자 입력(unlock) 전에는 아무 소리도 내지 않는다. 그 전에 요청한 효과음은 버리고, 배경음악은 잠금이 풀리면 시작한다.
 * - 울음소리는 한 번에 하나만 낸다. 나는 동안 배경음악을 40%로 낮춘다.
 * - 화면 상태를 바꾸지 않는다. 서버 응답을 받은 쪽이 상황에 맞는 play* 를 부른다.
 */
export class SoundManager {
  private readonly backend: AudioBackend;
  private readonly storage: SettingsStorage | null;
  private readonly prepareCry: CryPreparer | null;
  private readonly revokeUrl: (url: string) => void;
  private readonly assetBase: string | undefined;

  private settings: AudioSettings;
  private readonly listeners = new Set<() => void>();
  private unlocked = false;
  private hidden = false;
  private disposed = false;

  private readonly assets = new Map<AssetSoundId, SoundSource>();
  private readonly active = new Set<ActiveSound>();
  private cry: ActiveSound | null = null;

  private bgmWanted = false;
  private bgm: PlayingSound | null = null;

  private petCryRequest: Blob | string | null = null;
  private petCryToken = 0;
  private petCryUrl: string | null = null;
  private petCrySource: SoundSource | null = null;

  constructor(options: SoundManagerOptions) {
    this.backend = options.backend;
    this.storage = options.storage ?? null;
    this.prepareCry = options.prepareCry ?? null;
    this.revokeUrl = options.revokeUrl ?? (() => undefined);
    this.assetBase = options.assetBase;
    this.settings = readAudioSettings(this.storage);
  }

  // ── 설정·잠금 상태 (React는 useSyncExternalStore로 구독) ──

  readonly getSettings = (): AudioSettings => this.settings;

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  updateSettings(patch: Partial<AudioSettings>): void {
    const next = mergeAudioSettings(this.settings, patch);
    const prev = this.settings;
    if (
      next.muted === prev.muted &&
      next.master === prev.master &&
      next.bgm === prev.bgm &&
      next.sfx === prev.sfx
    ) {
      return;
    }
    this.settings = next;
    writeAudioSettings(this.storage, next);
    this.applyVolumes();
    this.notify();
  }

  toggleMute(): void {
    this.updateSettings({ muted: !this.settings.muted });
  }

  // ── 잠금 해제·화면 숨김 ──

  readonly isUnlocked = (): boolean => this.unlocked;

  /** 사용자 입력 이벤트 안에서 부른다 (installAudioLifecycle) */
  unlock(): void {
    if (this.unlocked || this.disposed) return;
    this.unlocked = true;
    this.backend.resume();
    ASSET_SOUND_IDS.forEach((id) => this.asset(id));
    this.syncBgm();
    this.notify();
  }

  /** 탭이 숨으면 배경음악을 멈추고, 돌아오면 다시 튼다 */
  setHidden(hidden: boolean): void {
    this.hidden = hidden;
    this.syncBgm();
  }

  // ── 상황별 재생 ──

  playTouch(mood: Mood): void {
    this.playCue(planTouch(mood));
  }

  /** 행동 결과를 받은 뒤 부른다. mood는 결과 상태의 기분 */
  playAction(action: ActionType, mood: Mood, refused: boolean): void {
    this.playCue(planAction(action, mood, refused));
  }

  playSettle(): void {
    this.playCue(planSettle());
  }

  playEvent(good: boolean): void {
    this.playCue(planEvent(good));
  }

  /** 떠남 엔딩: 배경음악을 멈추고 울음소리를 한 번 낸 뒤 조용히 둔다. 돌려준 함수로 정리하면 배경음악을 다시 튼다 */
  playLeaveEnding(): () => void {
    this.stopBgm();
    const cry = this.playCue(planLeaveEnding());
    return () => {
      if (cry) this.finishCry(cry, { stop: true, restoreBgm: false });
      this.startBgm();
    };
  }

  // ── 배경음악 ──

  startBgm(): void {
    this.bgmWanted = true;
    this.syncBgm();
  }

  stopBgm(): void {
    this.bgmWanted = false;
    this.syncBgm();
  }

  isBgmPlaying(): boolean {
    return this.bgm !== null;
  }

  // ── 친구 울음소리 ──

  /**
   * 펫의 울음소리를 바꾼다. null이거나 불러오지 못하면 기본 울음소리를 쓴다.
   * 같은 원본을 다시 넘기면 아무것도 하지 않는다. 늦게 끝난 이전 요청은 버린다.
   */
  async setPetCry(source: Blob | string | null): Promise<void> {
    if (this.disposed || source === this.petCryRequest) return;
    this.petCryRequest = source;
    const token = (this.petCryToken += 1);
    if (!source || !this.prepareCry) {
      this.replacePetCry(null);
      return;
    }
    try {
      const url = await this.prepareCry(source);
      if (token !== this.petCryToken || this.disposed) {
        this.revokeUrl(url);
        return;
      }
      this.replacePetCry(url);
    } catch {
      if (token === this.petCryToken) this.replacePetCry(null);
    }
  }

  usesPetCry(): boolean {
    return this.petCryUrl !== null;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.active.forEach((active) => active.sound.stop());
    this.active.clear();
    this.cry = null;
    this.bgm?.stop();
    this.bgm = null;
    this.replacePetCry(null);
    this.assets.forEach((source) => source.unload());
    this.assets.clear();
    this.listeners.clear();
  }

  // ── 내부 ──

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }

  private playCue(cue: SoundCue): ActiveSound | null {
    if (!this.unlocked || this.disposed) return null;
    if (cue.sfx) this.playSfx(cue.sfx);
    return cue.cry ? this.playCry(cue.cry) : null;
  }

  private playSfx(cue: SfxCue): void {
    const active = this.start(this.asset(cue.id), cue.rate, 1, 'sfx');
    active.sound.onEnd(() => this.active.delete(active));
  }

  private playCry(cue: CryCue): ActiveSound {
    // 이미 낮춰 둔 배경음악은 그대로 두고 울음소리만 바꾼다
    if (this.cry) this.finishCry(this.cry, { stop: true, restoreBgm: false });
    const active = this.start(this.crySource(), cue.rate, cue.volume, 'sfx');
    this.cry = active;
    active.sound.onEnd(() => this.finishCry(active, { stop: false, restoreBgm: true }));
    this.bgm?.setVolume(this.bgmTarget(), BGM_DUCK.downMs);
    return active;
  }

  private finishCry(active: ActiveSound, opts: { stop: boolean; restoreBgm: boolean }): void {
    this.active.delete(active);
    if (opts.stop) active.sound.stop();
    if (this.cry !== active) return;
    this.cry = null;
    if (opts.restoreBgm) this.bgm?.setVolume(this.bgmTarget(), BGM_DUCK.upMs);
  }

  private start(
    source: SoundSource,
    rate: number,
    volume: number,
    channel: AudioChannel,
  ): ActiveSound {
    const sound = source.play({ rate, volume: volume * channelGain(this.settings, channel) });
    const active: ActiveSound = { sound, channel, volume };
    this.active.add(active);
    return active;
  }

  private syncBgm(): void {
    const shouldPlay = this.bgmWanted && this.unlocked && !this.hidden && !this.disposed;
    if (shouldPlay && !this.bgm) {
      const sound = this.asset(BGM_ID).play({ rate: 1, volume: 0 });
      this.bgm = sound;
      sound.setVolume(this.bgmTarget(), BGM_FADE.inMs);
    } else if (!shouldPlay && this.bgm) {
      this.bgm.stop(this.hidden ? 0 : BGM_FADE.outMs);
      this.bgm = null;
    }
  }

  private bgmTarget(): number {
    return channelGain(this.settings, 'bgm') * (this.cry ? BGM_DUCK.ratio : 1);
  }

  private applyVolumes(): void {
    this.active.forEach((active) =>
      active.sound.setVolume(active.volume * channelGain(this.settings, active.channel)),
    );
    this.bgm?.setVolume(this.bgmTarget());
  }

  private asset(id: AssetSoundId): SoundSource {
    let source = this.assets.get(id);
    if (!source) {
      source = this.backend.createSource({
        src: assetSources(id, this.assetBase),
        loop: id === BGM_ID,
      });
      this.assets.set(id, source);
    }
    return source;
  }

  private crySource(): SoundSource {
    const url = this.petCryUrl;
    if (url && !this.petCrySource) {
      const source = this.backend.createSource({
        src: [url],
        format: ['wav'],
        // 재생할 수 없는 파일이면 다음부터 기본 울음소리
        onLoadError: () => {
          if (this.petCrySource === source) this.replacePetCry(null);
        },
      });
      this.petCrySource = source;
    }
    return this.petCrySource ?? this.asset(DEFAULT_CRY_ID);
  }

  private replacePetCry(url: string | null): void {
    if (this.cry) this.finishCry(this.cry, { stop: true, restoreBgm: true });
    this.petCrySource?.unload();
    this.petCrySource = null;
    if (this.petCryUrl) this.revokeUrl(this.petCryUrl);
    this.petCryUrl = url;
  }
}
