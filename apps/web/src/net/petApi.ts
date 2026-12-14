import { petCredentialsSchema, type Pet, type PetCredentials } from '@grooming/shared';

export interface CreatePetRequest {
  name: string;
  face: Blob;
  voice?: File | null;
  consent: boolean;
}

export interface CreatePetResponse {
  petId: string;
  token: string;
  pet: Pet;
}

const STORAGE_KEY = 'go:pet';

/** VITE_API_URL이 없을 때 쓰는 주소 (ARCHITECTURE 4장) */
const PRODUCTION_API_URL = 'https://api.groomingonline.site';
const LOCAL_API_URL = 'http://localhost:8787';

interface ApiEnv {
  VITE_API_URL?: string;
  PROD?: boolean;
}

/**
 * API 주소. VITE_API_URL이 있으면 그것을, 없으면 운영 빌드는 운영 API를, 개발 서버는 로컬 wrangler dev를 쓴다.
 * 끝에 붙은 /는 떼서 `${base}/pets`가 `//pets`가 되지 않게 한다
 */
export function resolveApiBaseUrl(env: ApiEnv | undefined): string {
  const configured = env?.VITE_API_URL?.trim();
  const url = configured || (env?.PROD ? PRODUCTION_API_URL : LOCAL_API_URL);
  return url.replace(/\/+$/, '');
}

function getDefaultApiBaseUrl(): string {
  return resolveApiBaseUrl((import.meta as { env?: ApiEnv }).env);
}

export function savePetCredentials(petId: string, token: string): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ petId, token }));
}

type CredentialStorage = Pick<Storage, 'getItem' | 'removeItem'>;

/** localStorage['go:pet']을 읽어 검증한다. 없거나 형식이 틀리면 null */
export function loadPetCredentials(
  storage: CredentialStorage = localStorage,
): PetCredentials | null {
  const raw = storage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    const parsed = petCredentialsSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function clearPetCredentials(storage: CredentialStorage = localStorage): void {
  storage.removeItem(STORAGE_KEY);
}

export function getPetFaceUrl(petId: string, baseUrl = getDefaultApiBaseUrl()): string {
  return `${baseUrl}/pets/${encodeURIComponent(petId)}/face`;
}

/** WebSocket 주소. http → ws, https → wss */
export function getPetSocketUrl(petId: string, baseUrl = getDefaultApiBaseUrl()): string {
  const url = new URL(`${baseUrl}/pets/${encodeURIComponent(petId)}/ws`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

export function getPetVoiceUrl(petId: string, baseUrl = getDefaultApiBaseUrl()): string {
  return `${baseUrl}/pets/${encodeURIComponent(petId)}/voice`;
}

/** 서버에서 펫·사진·기록을 지운다. 이미 없으면(404) 지워진 것으로 본다 */
export async function deletePet(
  credentials: PetCredentials,
  baseUrl = getDefaultApiBaseUrl(),
  fetchImpl: typeof fetch = fetch,
): Promise<void> {
  const res = await fetchImpl(`${baseUrl}/pets/${encodeURIComponent(credentials.petId)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${credentials.token}` },
  });
  if (res.ok || res.status === 404) return;

  let message = `기록을 지우지 못했습니다. (HTTP ${res.status})`;
  try {
    const body = (await res.json()) as { error?: unknown };
    if (typeof body.error === 'string') message = body.error;
  } catch {
    // 본문이 JSON이 아니면 기본 문구를 쓴다
  }
  throw new Error(message);
}

export interface RestartOptions {
  storage?: CredentialStorage;
  baseUrl?: string;
  fetchImpl?: typeof fetch;
}

/** 엔딩 후 "새로 키우기": 서버 데이터를 지운 뒤에만 로컬 접근 정보를 비운다 */
export async function restartAfterEnding(options: RestartOptions = {}): Promise<void> {
  const storage = options.storage ?? localStorage;
  const credentials = loadPetCredentials(storage);
  if (credentials) {
    await deletePet(credentials, options.baseUrl, options.fetchImpl);
  }
  clearPetCredentials(storage);
}

export async function createPet(
  req: CreatePetRequest,
  baseUrl = getDefaultApiBaseUrl(),
): Promise<CreatePetResponse> {
  const form = new FormData();
  form.append('name', req.name.trim());
  const faceFilename = req.face.type === 'image/jpeg' ? 'face.jpg' : 'face.webp';
  form.append('face', req.face, faceFilename);
  if (req.voice) {
    form.append('voice', req.voice, req.voice.name);
  }
  form.append('consent', req.consent ? 'true' : 'false');

  const res = await fetch(`${baseUrl}/pets`, {
    method: 'POST',
    body: form,
  });

  const text = await res.text();
  let data: (CreatePetResponse & { error?: string }) | null = null;
  try {
    data = JSON.parse(text) as CreatePetResponse & { error?: string };
  } catch {
    data = null;
  }

  if (!res.ok || !data) {
    throw new Error(data?.error ?? `캐릭터 생성에 실패했습니다. (HTTP ${res.status})`);
  }

  savePetCredentials(data.petId, data.token);
  return data;
}
