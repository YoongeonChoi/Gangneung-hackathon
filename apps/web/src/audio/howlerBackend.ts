import { Howl, Howler } from 'howler';
import type {
  AudioBackend,
  PlayOptions,
  PlayingSound,
  SoundSource,
  SourceSpec,
} from './backend.js';

/**
 * Howler(Web Audio) 백엔드. 소리마다 Howl 하나, 재생마다 sound id 하나.
 * Howl은 로드 전에 부른 play·rate·volume·fade를 큐에 쌓았다가 로드되면 순서대로 실행한다.
 */
class HowlerSource implements SoundSource {
  private readonly howl: Howl;

  constructor(spec: SourceSpec) {
    this.howl = new Howl({
      src: [...spec.src],
      format: spec.format ? [...spec.format] : undefined,
      loop: spec.loop ?? false,
      preload: true,
      onloaderror: () => spec.onLoadError?.(),
    });
  }

  play({ rate, volume }: PlayOptions): PlayingSound {
    const howl = this.howl;
    const id = howl.play();
    howl.rate(rate, id);
    howl.volume(volume, id);
    // 로드 전에는 지정한 값이 아직 적용되지 않았으므로 마지막 목표값에서 페이드를 시작한다
    let target = volume;
    const currentVolume = (): number => {
      if (howl.state() !== 'loaded') return target;
      const value = howl.volume(id);
      return typeof value === 'number' ? value : target;
    };

    return {
      setVolume(next, fadeMs = 0) {
        if (fadeMs > 0) howl.fade(currentVolume(), next, fadeMs, id);
        else howl.volume(next, id);
        target = next;
      },
      stop(fadeMs = 0) {
        if (fadeMs > 0) {
          howl.once('fade', () => howl.stop(id), id);
          howl.fade(currentVolume(), 0, fadeMs, id);
        } else {
          howl.stop(id);
        }
        target = 0;
      },
      onEnd(callback) {
        howl.once('end', () => callback(), id);
      },
    };
  }

  unload(): void {
    this.howl.unload();
  }
}

export function createHowlerBackend(): AudioBackend {
  return {
    createSource: (spec) => new HowlerSource(spec),
    resume() {
      // Howler도 첫 입력에서 스스로 잠금을 풀지만, 우리가 받은 입력 안에서 한 번 더 확실히 깨운다
      const ctx = Howler.ctx as AudioContext | undefined;
      if (ctx && ctx.state !== 'running') ctx.resume().catch(() => undefined);
    },
  };
}
