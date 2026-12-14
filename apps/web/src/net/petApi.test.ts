import { describe, expect, it, vi } from 'vitest';
import {
  deletePet,
  getPetSocketUrl,
  deleteSavedPet,
  loadPetCredentials,
  resolveApiBaseUrl,
} from './petApi.js';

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

describe('resolveApiBaseUrl', () => {
  it('VITE_API_URL이 있으면 그 주소를 쓰고 끝의 /는 뗀다', () => {
    expect(resolveApiBaseUrl({ VITE_API_URL: 'https://api.example', PROD: true })).toBe(
      'https://api.example',
    );
    expect(resolveApiBaseUrl({ VITE_API_URL: ' https://api.example// ', PROD: false })).toBe(
      'https://api.example',
    );
  });

  it('VITE_API_URL이 없으면 운영 빌드는 운영 API, 개발은 로컬 wrangler dev', () => {
    expect(resolveApiBaseUrl({ PROD: true })).toBe('https://api.groomingonline.site');
    expect(resolveApiBaseUrl({ VITE_API_URL: '', PROD: true })).toBe(
      'https://api.groomingonline.site',
    );
    expect(resolveApiBaseUrl({ PROD: false })).toBe('http://localhost:8787');
    expect(resolveApiBaseUrl(undefined)).toBe('http://localhost:8787');
  });

  it('운영 API 주소는 wss WebSocket 주소가 된다', () => {
    expect(getPetSocketUrl(PET_ID, resolveApiBaseUrl({ PROD: true }))).toBe(
      `wss://api.groomingonline.site/pets/${PET_ID}/ws`,
    );
  });
});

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

describe('deleteSavedPet', () => {
  it('서버 삭제가 성공해야 localStorage를 비운다', async () => {
    const storage = memoryStorage({ 'go:pet': JSON.stringify({ petId: PET_ID, token: 't' }) });
    await expect(
      deleteSavedPet({ storage, baseUrl: BASE, fetchImpl: fakeFetch(500) }),
    ).rejects.toThrow();
    expect(storage.data.has('go:pet')).toBe(true);

    await deleteSavedPet({ storage, baseUrl: BASE, fetchImpl: fakeFetch(204) });
    expect(storage.data.has('go:pet')).toBe(false);
  });

  it('접근 정보가 없거나 깨져 있으면 요청 없이 비우기만 한다', async () => {
    const fetchSpy = fakeFetch(204);
    const storage = memoryStorage({ 'go:pet': 'garbage' });
    await deleteSavedPet({ storage, baseUrl: BASE, fetchImpl: fetchSpy });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(storage.data.has('go:pet')).toBe(false);
  });

  it('토큰이 맞지 않으면(401) 이 기기로는 지울 수 없으니 접근 정보만 비운다', async () => {
    const storage = memoryStorage({ 'go:pet': JSON.stringify({ petId: PET_ID, token: 't' }) });
    await deleteSavedPet({
      storage,
      baseUrl: BASE,
      fetchImpl: fakeFetch(401, { error: '토큰 불일치' }),
    });
    expect(storage.data.has('go:pet')).toBe(false);
  });
});
