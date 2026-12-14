/**
 * 실제 재생 장치(Howler)와 SoundManager 사이의 얇은 경계.
 * 매니저 로직은 이 인터페이스만 알아서, 테스트에서는 가짜 백엔드로 바꿔 끼운다.
 */

export interface PlayOptions {
  rate: number;
  volume: number;
}

/** 재생 중인 소리 하나 */
export interface PlayingSound {
  setVolume(volume: number, fadeMs?: number): void;
  /** fadeMs가 있으면 줄인 뒤 멈춘다 */
  stop(fadeMs?: number): void;
  /** 끝까지 재생됐을 때만 부른다. stop()으로 멈추면 부르지 않는다 */
  onEnd(callback: () => void): void;
}

export interface SourceSpec {
  src: readonly string[];
  /** 확장자로 형식을 알 수 없는 주소(blob: 등)일 때 */
  format?: readonly string[];
  loop?: boolean;
  onLoadError?: () => void;
}

/** 불러온 소리 파일 하나. 여러 번 겹쳐 재생할 수 있다 */
export interface SoundSource {
  play(options: PlayOptions): PlayingSound;
  unload(): void;
}

export interface AudioBackend {
  createSource(spec: SourceSpec): SoundSource;
  /** 사용자 입력 안에서 불러 브라우저의 오디오 잠금을 푼다 */
  resume(): void;
}
