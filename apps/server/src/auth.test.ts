import { describe, expect, it } from 'vitest';
import { generateToken, hashToken } from './auth.js';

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
