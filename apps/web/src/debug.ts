/** VITE_DEBUG=true일 때만 켜지는 개발용 기능 (CONTRIBUTING 8장) */
export function isDebugEnabled(): boolean {
  return (import.meta as { env?: { VITE_DEBUG?: string } }).env?.VITE_DEBUG === 'true';
}

export const ENDING_PREVIEWS = ['senior', 'left', 'released'] as const;
export type EndingPreviewKind = (typeof ENDING_PREVIEWS)[number];

/** `?preview=senior|left|released` → 엔딩 화면 미리보기 (디버그 전용) */
export function readEndingPreview(
  search: string,
  debug = isDebugEnabled(),
): EndingPreviewKind | null {
  if (!debug) return null;
  const value = new URLSearchParams(search).get('preview');
  return ENDING_PREVIEWS.find((kind) => kind === value) ?? null;
}
