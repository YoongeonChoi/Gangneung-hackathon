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

export function savePetCredentials(petId: string, token: string): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ petId, token }));
}

export async function createPet(
  req: CreatePetRequest,
  baseUrl = 'http://localhost:8787',
): Promise<CreatePetResponse> {
  const form = new FormData();
  form.append('name', req.name.trim());
  form.append('face', req.face, 'face.webp');
  if (req.voice) {
    form.append('voice', req.voice, req.voice.name);
  }
  form.append('consent', req.consent ? 'true' : 'false');

  const res = await fetch(`${baseUrl}/pets`, {
    method: 'POST',
    body: form,
  });

  const data = (await res.json()) as CreatePetResponse & { error?: string };
  if (!res.ok) {
    throw new Error(data.error ?? '캐릭터 생성에 실패했습니다.');
  }

  savePetCredentials(data.petId, data.token);
  return data;
}
