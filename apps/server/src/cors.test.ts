import { describe, expect, it } from 'vitest';
import { DEFAULT_ALLOWED_ORIGINS, isAllowedOrigin, parseAllowedOrigins } from './cors.js';

describe('parseAllowedOrigins', () => {
  it('값이 없으면 기본 목록, 있으면 쉼표로 나눠 공백을 지운다', () => {
    expect(parseAllowedOrigins(undefined)).toBe(DEFAULT_ALLOWED_ORIGINS);
    expect(parseAllowedOrigins('')).toBe(DEFAULT_ALLOWED_ORIGINS);
    expect(parseAllowedOrigins(' https://a.example , ,https://b.example ')).toEqual([
      'https://a.example',
      'https://b.example',
    ]);
  });
});

describe('isAllowedOrigin', () => {
  const allowed = DEFAULT_ALLOWED_ORIGINS;

  it('운영 도메인, www, 로컬 개발 서버를 허용한다', () => {
    expect(isAllowedOrigin('https://groomingonline.site', allowed)).toBe(true);
    expect(isAllowedOrigin('https://www.groomingonline.site', allowed)).toBe(true);
    expect(isAllowedOrigin('http://localhost:5173', allowed)).toBe(true);
  });

  it('Vercel 미리보기 주소(호스트 한 칸)를 허용한다', () => {
    expect(isAllowedOrigin('https://grooming-git-dev-team.vercel.app', allowed)).toBe(true);
    expect(isAllowedOrigin('https://grooming-abc123-team.vercel.app', allowed)).toBe(true);
  });

  it('와일드카드는 점을 넘지 않고, 스킴·포트·접미사가 정확히 같아야 한다', () => {
    expect(isAllowedOrigin('https://vercel.app', allowed)).toBe(false);
    expect(isAllowedOrigin('https://a.b.vercel.app', allowed)).toBe(false);
    expect(isAllowedOrigin('http://preview.vercel.app', allowed)).toBe(false);
    expect(isAllowedOrigin('https://preview.vercel.app:8443', allowed)).toBe(false);
    expect(isAllowedOrigin('https://preview.vercel.app.evil.example', allowed)).toBe(false);
    expect(isAllowedOrigin('https://evilvercel.app', allowed)).toBe(false);
  });

  it('목록에 없는 Origin, 빈 값, "null"은 거부한다', () => {
    expect(isAllowedOrigin('https://groomingonline.site.evil.example', allowed)).toBe(false);
    expect(isAllowedOrigin('https://evil.example', allowed)).toBe(false);
    expect(isAllowedOrigin('http://groomingonline.site', allowed)).toBe(false);
    expect(isAllowedOrigin('http://localhost:5174', allowed)).toBe(false);
    expect(isAllowedOrigin('null', allowed)).toBe(false);
    expect(isAllowedOrigin(null, allowed)).toBe(false);
  });

  it('환경 변수 목록의 패턴 안 특수문자는 글자 그대로 비교한다', () => {
    const custom = parseAllowedOrigins('https://grooming-*.vercel.app,https://a+b.example');
    expect(isAllowedOrigin('https://grooming-git-dev.vercel.app', custom)).toBe(true);
    expect(isAllowedOrigin('https://other-git-dev.vercel.app', custom)).toBe(false);
    expect(isAllowedOrigin('https://a+b.example', custom)).toBe(true);
    expect(isAllowedOrigin('https://aab.example', custom)).toBe(false);
    expect(isAllowedOrigin('https://groomingonline.site', custom)).toBe(false);
  });
});
