import { BALANCE, createPetFieldsSchema } from '@grooming/shared';
import { generateToken, hashToken, parseBearerToken } from './auth.js';
import { PetRoom } from './PetRoom.js';
import { UploadValidationError, validateFaceFile, validateVoiceFile } from './validation.js';

export { PetRoom };

export interface Env {
  PET_ROOM: DurableObjectNamespace<PetRoom>;
  ALLOWED_ORIGINS?: string;
  /** 'true'면 WebSocket debug 명령을 처리한다. 로컬 .dev.vars에서만 켠다 */
  DEBUG?: string;
}

const DEFAULT_ALLOWED_ORIGINS = ['https://groomingonline.site', 'http://localhost:5173'];
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isAllowedOrigin(origin: string | null, env: Env): boolean {
  if (!origin) return false;
  const configured = env.ALLOWED_ORIGINS
    ? env.ALLOWED_ORIGINS.split(',').map((s) => s.trim())
    : DEFAULT_ALLOWED_ORIGINS;
  return configured.includes(origin);
}

function withCors(response: Response, origin: string | null, env: Env): Response {
  if (!isAllowedOrigin(origin, env) || !origin) {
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
  const contentLength = Number(request.headers.get('content-length') ?? '0');
  if (Number.isFinite(contentLength) && contentLength > BALANCE.upload.requestMaxBytes) {
    return Response.json({ error: '요청 본문이 너무 큽니다.' }, { status: 413 });
  }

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

    const stub = env.PET_ROOM.get(env.PET_ROOM.idFromName(petId));
    const result = await stub.init({
      petId,
      name: parsed.data.name,
      tokenHash,
      face,
      voice,
    });

    if ('conflict' in result) {
      return Response.json({ error: '이미 존재하는 펫입니다.' }, { status: 409 });
    }

    return Response.json({ petId, token, pet: result.pet }, { status: 201 });
  } catch (err) {
    if (err instanceof UploadValidationError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    return Response.json({ error: '서버 내부 오류가 발생했습니다.' }, { status: 500 });
  }
}

async function handleDeletePet(request: Request, env: Env, petId: string): Promise<Response> {
  const token = parseBearerToken(request.headers.get('Authorization'));
  if (!token) {
    return Response.json({ error: '인증 토큰이 필요합니다.' }, { status: 401 });
  }

  const stub = env.PET_ROOM.get(env.PET_ROOM.idFromName(petId));
  const result = await stub.deletePet(await hashToken(token));
  switch (result) {
    case 'deleted':
      return new Response(null, { status: 204 });
    case 'unauthorized':
      return Response.json({ error: '토큰이 일치하지 않습니다.' }, { status: 401 });
    case 'notFound':
      return Response.json({ error: '펫을 찾을 수 없습니다.' }, { status: 404 });
  }
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = request.headers.get('Origin');

    if (request.method === 'OPTIONS') {
      return withCors(new Response(null, { status: 204 }), origin, env);
    }

    const url = new URL(request.url);

    // WebSocket은 CORS 대상이 아니므로 응답을 감싸지 않는다(감싸면 webSocket이 빠진다)
    const wsMatch = url.pathname.match(/^\/pets\/([^/]+)\/ws$/);
    if (request.method === 'GET' && wsMatch) {
      const petId = wsMatch[1];
      if (!petId || !UUID_RE.test(petId)) {
        return new Response('Not Found', { status: 404 });
      }
      if (origin && !isAllowedOrigin(origin, env)) {
        return new Response('Forbidden', { status: 403 });
      }
      if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
        return new Response('Expected WebSocket', { status: 426 });
      }
      const stub = env.PET_ROOM.get(env.PET_ROOM.idFromName(petId));
      return stub.fetch(request);
    }

    if (request.method === 'POST' && url.pathname === '/pets') {
      const res = await handleCreatePet(request, env);
      return withCors(res, origin, env);
    }

    const petMatch = url.pathname.match(/^\/pets\/([^/]+)$/);
    if (request.method === 'DELETE' && petMatch) {
      const petId = petMatch[1];
      if (!petId || !UUID_RE.test(petId)) {
        return withCors(new Response('Not Found', { status: 404 }), origin, env);
      }
      return withCors(await handleDeletePet(request, env, petId), origin, env);
    }

    const assetMatch = url.pathname.match(/^\/pets\/([^/]+)\/(face|voice)$/);
    if (request.method === 'GET' && assetMatch) {
      const petId = assetMatch[1];
      const kind = assetMatch[2] as 'face' | 'voice' | undefined;
      if (!petId || !kind || !UUID_RE.test(petId)) {
        return withCors(new Response('Not Found', { status: 404 }), origin, env);
      }
      const stub = env.PET_ROOM.get(env.PET_ROOM.idFromName(petId));
      const asset = await stub.getAsset(kind);
      if (!asset) {
        return withCors(new Response('Not Found', { status: 404 }), origin, env);
      }

      const headers = new Headers({
        'Content-Type': asset.mime,
        'X-Content-Type-Options': 'nosniff',
      });
      if (kind === 'face') {
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      }
      return withCors(new Response(asset.data, { status: 200, headers }), origin, env);
    }

    return withCors(new Response('Not Found', { status: 404 }), origin, env);
  },
};
