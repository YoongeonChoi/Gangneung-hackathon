/** 울음소리 재생 속도 (DESIGN.md 6장) */
export const CRY_RATE = {
  leaveEnding: 0.75,
} as const;

/**
 * 울음소리를 한 번 재생한다. 브라우저가 자동 재생을 막으면 조용히 넘어간다.
 * TODO(C): Howler 사운드 매니저가 생기면 그쪽으로 옮기고, 울음소리가 없을 때 sfx-cry-default 재생
 */
export function playCryOnce(src: string, rate: number): () => void {
  const audio = new Audio(src);
  audio.playbackRate = rate;
  audio.preservesPitch = false;
  audio.play().catch(() => undefined);
  return () => {
    audio.pause();
    audio.removeAttribute('src');
    audio.load();
  };
}
