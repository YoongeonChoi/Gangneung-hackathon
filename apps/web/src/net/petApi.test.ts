import { describe, expect, it, vi } from 'vitest';
import { deletePet, loadPetCredentials, restartAfterEnding } from './petApi.js';

const PET_ID = '6f1c2b1e-8a4d-4c1e-9f7a-2d3b4c5d6e7f';
const BASE = 'http://api.test';

function memoryStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    removeItem: (key: string) => {
      data.delete(key);
    },
    data,
  };
}

function fakeFetch(status: number, body?: unknown) {
  return vi.fn(
    async () =>
      new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
  );
}

describe('loadPetCredentials', () => {
  it('형식이 맞을 때만 접근 정보를 돌려준다', () => {
    const ok = memoryStorage({ 'go:pet': JSON.stringify({ petId: PET_ID, token: 't' }) });
    expect(loadPetCredentials(ok)).toEqual({ petId: PET_ID, token: 't' });
    expect(loadPetCredentials(memoryStorage())).toBeNull();
    expect(loadPetCredentials(memoryStorage({ 'go:pet': '{broken' }))).toBeNull();
    expect(loadPetCredentials(memoryStorage({ 'go:pet': '{"petId":"x"}' }))).toBeNull();
  });
});

describe('deletePet', () => {
  it('Bearer 토큰으로 DELETE를 보내고 204·404를 성공으로 본다', async () => {
    const fetch204 = fakeFetch(204);
    await deletePet({ petId: PET_ID, token: 'secret' }, BASE, fetch204);
    expect(fetch204).toHaveBeenCalledWith(`${BASE}/pets/${PET_ID}`, {
      method: 'DELETE',
      headers: { Authorization: 'Bearer secret' },
    });
    await expect(
      deletePet({ petId: PET_ID, token: 'secret' }, BASE, fakeFetch(404, { error: 'x' })),
    ).resolves.toBeUndefined();
  });

  it('그 밖의 실패는 서버 메시지로 오류를 던진다', async () => {
    await expect(
      deletePet({ petId: PET_ID, token: 'bad' }, BASE, fakeFetch(401, { error: '토큰 불일치' })),
    ).rejects.toThrow('토큰 불일치');
    await expect(deletePet({ petId: PET_ID, token: 'x' }, BASE, fakeFetch(500))).rejects.toThrow(
      'HTTP 500',
    );
  });
});

describe('restartAfterEnding', () => {
  it('서버 삭제가 성공해야 localStorage를 비운다', async () => {
    const storage = memoryStorage({ 'go:pet': JSON.stringify({ petId: PET_ID, token: 't' }) });
    await expect(
      restartAfterEnding({ storage, baseUrl: BASE, fetchImpl: fakeFetch(500) }),
    ).rejects.toThrow();
    expect(storage.data.has('go:pet')).toBe(true);

    await restartAfterEnding({ storage, baseUrl: BASE, fetchImpl: fakeFetch(204) });
    expect(storage.data.has('go:pet')).toBe(false);
  });

  it('접근 정보가 없거나 깨져 있으면 요청 없이 비우기만 한다', async () => {
    const fetchSpy = fakeFetch(204);
    const storage = memoryStorage({ 'go:pet': 'garbage' });
    await restartAfterEnding({ storage, baseUrl: BASE, fetchImpl: fetchSpy });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(storage.data.has('go:pet')).toBe(false);
  });
});
