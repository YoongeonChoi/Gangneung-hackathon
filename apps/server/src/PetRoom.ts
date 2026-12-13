import { DurableObject } from 'cloudflare:workers';
import { mulberry32, rollPet, type Pet } from '@grooming/shared';

export interface InitPetPayload {
  petId: string;
  name: string;
  tokenHash: string;
  face: { mime: string; bytes: number[] };
  voice: { mime: string; bytes: number[] } | null;
}

export class PetRoom extends DurableObject {
  private initialized = false;

  private ensureSchema(): void {
    if (this.initialized) return;
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS pet (
        id TEXT PRIMARY KEY,
        token_hash TEXT NOT NULL,
        data TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS assets (
        kind TEXT PRIMARY KEY,
        mime TEXT NOT NULL,
        data BLOB NOT NULL
      );
      CREATE TABLE IF NOT EXISTS daily_log (
        day INTEGER PRIMARY KEY,
        before TEXT NOT NULL,
        after TEXT NOT NULL,
        events TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS action_log (
        request_id TEXT PRIMARY KEY,
        response TEXT NOT NULL
      );
    `);
    this.initialized = true;
  }

  async fetch(request: Request): Promise<Response> {
    this.ensureSchema();
    const url = new URL(request.url);

    if (request.method === 'POST' && url.pathname === '/init') {
      const payload = (await request.json()) as InitPetPayload;
      const existing = this.ctx.storage.sql
        .exec('SELECT id FROM pet WHERE id = ?', payload.petId)
        .toArray();
      if (existing.length > 0) {
        return Response.json({ error: '이미 존재하는 펫입니다.' }, { status: 409 });
      }

      const seedBuf = new Uint32Array(1);
      crypto.getRandomValues(seedBuf);
      const rng = mulberry32(seedBuf[0] ?? Date.now());

      const pet: Pet = rollPet({
        id: payload.petId,
        name: payload.name,
        hasVoice: payload.voice !== null,
        now: Date.now(),
        rng,
      });

      this.ctx.storage.sql.exec(
        'INSERT INTO pet (id, token_hash, data) VALUES (?, ?, ?)',
        pet.id,
        payload.tokenHash,
        JSON.stringify(pet),
      );
      this.ctx.storage.sql.exec(
        'INSERT INTO assets (kind, mime, data) VALUES (?, ?, ?)',
        'face',
        payload.face.mime,
        new Uint8Array(payload.face.bytes),
      );
      if (payload.voice) {
        this.ctx.storage.sql.exec(
          'INSERT INTO assets (kind, mime, data) VALUES (?, ?, ?)',
          'voice',
          payload.voice.mime,
          new Uint8Array(payload.voice.bytes),
        );
      }

      return Response.json({ pet }, { status: 201 });
    }

    if (request.method === 'GET' && (url.pathname === '/face' || url.pathname === '/voice')) {
      const kind = url.pathname.slice(1);
      const rows = this.ctx.storage.sql
        .exec<{ mime: string; data: ArrayBuffer }>('SELECT mime, data FROM assets WHERE kind = ?', kind)
        .toArray();
      const row = rows[0];
      if (!row) {
        return new Response('Not Found', { status: 404 });
      }

      const headers = new Headers({ 'Content-Type': row.mime });
      if (kind === 'face') {
        headers.set('Cache-Control', 'public, max-age=31536000, immutable');
      }
      return new Response(row.data, { status: 200, headers });
    }

    return new Response('Not Found', { status: 404 });
  }
}
