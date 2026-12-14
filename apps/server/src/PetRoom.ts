import { DurableObject } from 'cloudflare:workers';
import { mulberry32, rollPet, type Pet } from '@grooming/shared';
import { timingSafeEqual } from './auth.js';
import { SqlPetStore } from './db.js';

export interface InitPetPayload {
  petId: string;
  name: string;
  tokenHash: string;
  face: { mime: string; bytes: Uint8Array };
  voice: { mime: string; bytes: Uint8Array } | null;
}

export type DeletePetResult = 'deleted' | 'notFound' | 'unauthorized';

const WS_CLOSE_NORMAL = 1000;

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
        day INTEGER NOT NULL,
        slot TEXT NOT NULL,
        action TEXT NOT NULL,
        refused INTEGER NOT NULL,
        created_at INTEGER NOT NULL,
        response TEXT NOT NULL
      );
    `);
    this.initialized = true;
  }

  async init(payload: InitPetPayload): Promise<{ pet: Pet } | { conflict: true }> {
    this.ensureSchema();
    const existing = this.ctx.storage.sql
      .exec('SELECT id FROM pet WHERE id = ?', payload.petId)
      .toArray();
    if (existing.length > 0) {
      return { conflict: true };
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
      payload.face.bytes,
    );
    if (payload.voice) {
      this.ctx.storage.sql.exec(
        'INSERT INTO assets (kind, mime, data) VALUES (?, ?, ?)',
        'voice',
        payload.voice.mime,
        payload.voice.bytes,
      );
    }

    return { pet };
  }

  /** 토큰 해시가 맞으면 펫·파일·기록을 모두 지우고 열린 연결을 닫는다 (엔딩 후 새로 시작) */
  async deletePet(tokenHash: string): Promise<DeletePetResult> {
    const store = new SqlPetStore(this.ctx.storage.sql);
    if (!store.hasPetTable()) return 'notFound';

    const storedHash = store.loadTokenHash();
    if (storedHash === null) return 'notFound';
    if (!timingSafeEqual(storedHash, tokenHash)) return 'unauthorized';

    for (const ws of this.ctx.getWebSockets()) {
      ws.close(WS_CLOSE_NORMAL, 'pet deleted');
    }
    await this.ctx.storage.deleteAll();
    this.initialized = false;
    return 'deleted';
  }

  async getAsset(kind: 'face' | 'voice'): Promise<{ mime: string; data: ArrayBuffer } | null> {
    const tables = this.ctx.storage.sql
      .exec<{ name: string }>("SELECT name FROM sqlite_master WHERE type='table' AND name='assets'")
      .toArray();
    if (tables.length === 0) {
      return null;
    }

    const rows = this.ctx.storage.sql
      .exec<{ mime: string; data: ArrayBuffer }>('SELECT mime, data FROM assets WHERE kind = ?', kind)
      .toArray();
    return rows[0] ?? null;
  }
}
