import { createPetFieldsSchema } from '@grooming/shared';
import { generateToken, hashToken } from './auth.js';
import { PetRoom, type InitPetPayload } from './PetRoom.js';
import { UploadValidationError, validateFaceFile, validateVoiceFile } from './validation.js';

export { PetRoom };

export interface Env {
  PET_ROOM: DurableObjectNamespace;
}

const ALLOWED_ORIGINS = new Set(['https://groomingonline.site', 'http://localhost:5173']);

function isAllowedOrigin(origin: string | null): boolean {
  if (!origin) return false;
  if (ALLOWED_ORIGINS.has(origin)) return true;
  return /^https:\/\/[a-z0-9-]+\.vercel\.app$/i.test(origin);
}

function withCors(response: Response, origin: string | null): Response {
  if (!isAllowedOrigin(origin) || !origin) {
    return response;
  }
  const headers = new Headers(response.headers);
  headers.set('Access-Control-Allow-Origin', origin);
  headers.set('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
  headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  headers.set('Vary', 'Origin');
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}

async function handleCreatePet(request: Request, env: Env): Promise<Response> {
  const contentType = request.headers.get('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    return Response.json(
      { error: 'multipart/form-data 형식으로 요청해야 합니다.' },
      { status: 400 },
    );
  }

  const form = await request.formData();
  const parsed = createPetFieldsSchema.safeParse({
    name: form.get('name'),
    consent: form.get('consent'),
  });
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? '입력값이 올바르지 않습니다.' },
      { status: 400 },
    );
  }

  try {
    const face = await validateFaceFile(form.get('face'));
    const voice = await validateVoiceFile(form.get('voice'));

    const petId = crypto.randomUUID();
    const token = generateToken();
    const tokenHash = await hashToken(token);

    const payload: InitPetPayload = {
      petId,
      name: parsed.data.name,
      tokenHash,
      face: { mime: face.mime, bytes: Array.from(face.bytes) },
      voice: voice ? { mime: voice.mime, bytes: Array.from(voice.bytes) } : null,
    };

    const id = env.PET_ROOM.idFromName(petId);
    const stub = env.PET_ROOM.get(id);
    const doRes = await stub.fetch('https://pet-room/init', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });

    if (!doRes.ok) {
      return Response.json({ error: '캐릭터 생성에 실패했습니다.' }, { status: doRes.status });
    }

    const { pet } = (await doRes.json()) as { pet: unknown };
    return Response.json({ petId, token, pet }, { status: 201 });
  } catch (err) {
    if (err instanceof UploadValidationError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    return Response.json({ error: '서버 내부 오류가 발생했습니다.' }, { status: 500 });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      return withCors(new Response(null, { status: 204 }), origin);
    }

    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/pets') {
      const res = await handleCreatePet(request, env);
      return withCors(res, origin);
    }

    const assetMatch = url.pathname.match(/^\/pets\/([^/]+)\/(face|voice)$/);
    if (request.method === 'GET' && assetMatch) {
      const petId = assetMatch[1];
      const kind = assetMatch[2];
      if (!petId || !kind) {
        return withCors(new Response('Not Found', { status: 404 }), origin);
      }
      const stub = env.PET_ROOM.get(env.PET_ROOM.idFromName(petId));
      const res = await stub.fetch(`https://pet-room/${kind}`);
      return withCors(res, origin);
    }

    return withCors(new Response('Not Found', { status: 404 }), origin);
  },
};
