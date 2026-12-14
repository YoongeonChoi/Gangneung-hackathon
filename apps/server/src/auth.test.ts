import { describe, expect, it } from 'vitest';
import { generateToken, hashToken, parseBearerToken, timingSafeEqual } from './auth.js';

describe('auth token', () => {
  it('32바이트 base64url 토큰과 SHA-256 해시를 생성한다', async () => {
    const token = generateToken();
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);

    const hash1 = await hashToken(token);
    const hash2 = await hashToken(token);
    expect(hash1).toBe(hash2);
    expect(hash1).not.toBe(token);
  });
});

describe('parseBearerToken', () => {
  it('Bearer 접두어 뒤 토큰만 꺼내고, 형식이 다르면 null', () => {
    expect(parseBearerToken('Bearer abc_DEF-123')).toBe('abc_DEF-123');
    expect(parseBearerToken('bearer   abc ')).toBe('abc');
    expect(parseBearerToken(null)).toBeNull();
    expect(parseBearerToken('')).toBeNull();
    expect(parseBearerToken('Basic abc')).toBeNull();
    expect(parseBearerToken('Bearer')).toBeNull();
    expect(parseBearerToken('Bearer a b')).toBeNull();
  });
});

describe('timingSafeEqual', () => {
  it('내용과 길이가 모두 같을 때만 true', async () => {
    const hash = await hashToken('token');
    expect(timingSafeEqual(hash, await hashToken('token'))).toBe(true);
    expect(timingSafeEqual(hash, await hashToken('other'))).toBe(false);
    expect(timingSafeEqual('abc', 'abcd')).toBe(false);
    expect(timingSafeEqual('', '')).toBe(true);
  });
});
