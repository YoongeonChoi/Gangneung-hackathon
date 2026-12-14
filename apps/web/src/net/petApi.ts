import type { Pet } from '@grooming/shared';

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

function getDefaultApiBaseUrl(): string {
  const envUrl = (import.meta as { env?: { VITE_API_URL?: string } }).env?.VITE_API_URL;
  return envUrl && envUrl.length > 0 ? envUrl : 'http://localhost:8787';
}

export function savePetCredentials(petId: string, token: string): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ petId, token }));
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
