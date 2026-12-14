/**
 * CORS 허용 Origin (ARCHITECTURE 4장).
 * `ALLOWED_ORIGINS` 환경 변수가 있으면 기본 목록 대신 그 목록만 쓴다.
 */
export const DEFAULT_ALLOWED_ORIGINS: readonly string[] = [
  'https://groomingonline.site',
  'https://www.groomingonline.site',
  'https://*.vercel.app',
  'http://localhost:5173',
];

export function parseAllowedOrigins(value: string | undefined): readonly string[] {
  if (!value) return DEFAULT_ALLOWED_ORIGINS;
  return value
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

/** `*`는 호스트 이름의 한 칸(점이 없는 영문·숫자·하이픈)에만 맞는다. 나머지 글자는 그대로 비교한다 */
function wildcardToRegExp(pattern: string): RegExp {
  const source = pattern
    .split('*')
    .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
    .join('[a-z0-9-]+');
  return new RegExp(`^${source}$`, 'i');
}

export function isAllowedOrigin(origin: string | null, allowed: readonly string[]): boolean {
  if (!origin) return false;
  return allowed.some((pattern) =>
    pattern.includes('*') ? wildcardToRegExp(pattern).test(origin) : pattern === origin,
  );
}
