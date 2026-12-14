/** VITE_DEBUG=true일 때만 켜지는 개발용 기능 (CONTRIBUTING 8장) */
export function isDebugEnabled(): boolean {
  return (import.meta as { env?: { VITE_DEBUG?: string } }).env?.VITE_DEBUG === 'true';
}

export const ENDING_PREVIEWS = ['senior', 'left', 'released'] as const;
export type EndingPreviewKind = (typeof ENDING_PREVIEWS)[number];

export const PREVIEWS = [...ENDING_PREVIEWS, 'sound'] as const;
export type PreviewKind = (typeof PREVIEWS)[number];

/** `?preview=senior|left|released|sound` → 엔딩 화면·소리 미리보기 (디버그 전용) */
export function readPreview(search: string, debug = isDebugEnabled()): PreviewKind | null {
  if (!debug) return null;
  const value = new URLSearchParams(search).get('preview');
  return PREVIEWS.find((kind) => kind === value) ?? null;
}
