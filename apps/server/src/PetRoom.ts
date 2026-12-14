import { DurableObject } from 'cloudflare:workers';
import {
  HEARTBEAT_PING,
  HEARTBEAT_PONG,
  mulberry32,
  parseClientMessage,
  rollPet,
  type ClientMessage,
  type ConnectionEndingErrorCode,
  type Pet,
  type ServerMessage,
} from '@grooming/shared';
import { hashToken, timingSafeEqual } from './auth.js';
import { SqlPetStore } from './db.js';
import { handleSeniorChoice } from './ending.js';
import {
  errorMessage,
  handleAckSettlement,
  handleAct,
  handleDebug,
  messagesAfterHello,
  type GameContext,
} from './game.js';
import type { Env } from './index.js';

export interface InitPetPayload {
  petId: string;
  name: string;
  tokenHash: string;
  face: { mime: string; bytes: Uint8Array };
  voice: { mime: string; bytes: Uint8Array } | null;
}

export type DeletePetResult = 'deleted' | 'notFound' | 'unauthorized';

const WS_CLOSE_NORMAL = 1000;
const WS_CLOSE_POLICY = 1008;
/** 연결 뒤 hello를 기다리는 시간 (ARCHITECTURE 5장 신뢰성 규칙) */
const HELLO_TIMEOUT_MS = 5000;

/** 연결마다 붙여 두는 정보. 객체가 잠들었다 깨어나도 남는다 (Hibernation API) */
interface SocketAttachment {
  authed: boolean;
  connectedAt: number;
}

function readAttachment(ws: WebSocket): SocketAttachment {
  const value = ws.deserializeAttachment() as SocketAttachment | null;
  return value ?? { authed: false, connectedAt: 0 };
}

/** 연결을 끝내는 오류(CONNECTION_ENDING_ERROR_CODES)를 보내고 닫는다. 클라이언트는 다시 연결하지 않는다 */
function endConnection(
  ws: WebSocket,
  code: ConnectionEndingErrorCode,
  closeCode: number,
  reason: string,
): void {
  sendAll(ws, [errorMessage(code)]);
  try {
    ws.close(closeCode, reason);
  } catch {
    // 이미 닫히는 중인 연결
  }
}

function sendAll(ws: WebSocket, messages: ServerMessage[]): void {
  for (const message of messages) {
    try {
      ws.send(JSON.stringify(message));
    } catch {
      // 이미 닫힌 연결이면 보낼 곳이 없다. 클라이언트가 재연결하면 hello에서 state를 다시 받는다
      return;
    }
  }
}

function cryptoSeed(): number {
  const buf = new Uint32Array(1);
  crypto.getRandomValues(buf);
  return buf[0] ?? Date.now();
}

export class PetRoom extends DurableObject<Env> {
  private initialized = false;

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    // 하트비트는 객체를 깨우지 않고 런타임이 바로 답한다
    this.ctx.setWebSocketAutoResponse(
      new WebSocketRequestResponsePair(HEARTBEAT_PING, HEARTBEAT_PONG),
    );
  }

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

    const rng = mulberry32(cryptoSeed());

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

    // 열려 있는 다른 기기·탭이 재연결을 반복하지 않도록 이유를 먼저 보낸다
    for (const ws of this.ctx.getWebSockets()) {
      endConnection(ws, 'PET_NOT_FOUND', WS_CLOSE_NORMAL, 'pet deleted');
    }
    await this.ctx.storage.deleteAlarm();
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
      .exec<{ mime: string; data: ArrayBuffer }>(
        'SELECT mime, data FROM assets WHERE kind = ?',
        kind,
      )
      .toArray();
    return rows[0] ?? null;
  }

  // ── WebSocket 게임 루프 (ARCHITECTURE 5장) ──

  private store(): SqlPetStore {
    return new SqlPetStore(this.ctx.storage.sql, (fn) => this.ctx.storage.transactionSync(fn));
  }

  private gameContext(): GameContext {
    return { rng: mulberry32(cryptoSeed()), now: Date.now() };
  }

  /** GET /pets/:id/ws. Worker가 Upgrade 헤더와 petId를 확인한 뒤 넘긴다 */
  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected WebSocket', { status: 426 });
    }
    const store = this.store();
    if (!store.hasPetTable() || !store.loadPet()) {
      return this.rejectMissingPet();
    }
    this.ensureSchema();

    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    const connectedAt = Date.now();
    server.serializeAttachment({ authed: false, connectedAt } satisfies SocketAttachment);
    await this.scheduleHelloDeadline(connectedAt + HELLO_TIMEOUT_MS);

    return new Response(null, { status: 101, webSocket: client });
  }

  /**
   * 없는 펫(지워졌거나 만든 적 없음). 핸드셰이크를 404로 끊으면 브라우저는 일반 끊김과
   * 구별하지 못해 재연결만 반복한다. 그래서 연결을 받아 PET_NOT_FOUND를 보내고 바로 닫는다.
   * 저장소·알람에는 아무것도 쓰지 않는다.
   */
  private rejectMissingPet(): Response {
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    this.ctx.acceptWebSocket(server);
    endConnection(server, 'PET_NOT_FOUND', WS_CLOSE_NORMAL, 'pet not found');
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const message = typeof raw === 'string' ? parseClientMessage(raw) : null;
    if (!message) {
      sendAll(ws, [errorMessage('BAD_MESSAGE')]);
      return;
    }
    if (message.type === 'hello') {
      await this.handleHello(ws, message.token);
      return;
    }
    if (!readAttachment(ws).authed) {
      sendAll(ws, [errorMessage('UNAUTHORIZED')]);
      return;
    }

    try {
      sendAll(ws, this.handleGameMessage(message));
    } catch {
      sendAll(ws, [
        errorMessage('INTERNAL', message.type === 'act' ? message.requestId : undefined),
      ]);
    }
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    try {
      ws.close(code, reason);
    } catch {
      // 1005·1006처럼 보낼 수 없는 코드거나 이미 닫힌 연결
    }
  }

  /** hello를 받지 못한 채 시간이 지난 연결을 닫는다 */
  async alarm(): Promise<void> {
    const now = Date.now();
    let next: number | null = null;
    for (const ws of this.ctx.getWebSockets()) {
      const attachment = readAttachment(ws);
      // 이미 닫히는 중인 연결에 close를 부르면 예외가 나고, 알람 전체가 재시도로 밀린다
      if (attachment.authed || ws.readyState !== WebSocket.OPEN) continue;
      const deadline = attachment.connectedAt + HELLO_TIMEOUT_MS;
      if (deadline <= now) {
        try {
          ws.close(WS_CLOSE_POLICY, 'hello timeout');
        } catch {
          // 닫히는 중에 상태가 바뀐 경우
        }
      } else {
        next = next === null ? deadline : Math.min(next, deadline);
      }
    }
    if (next !== null) await this.ctx.storage.setAlarm(next);
  }

  private async scheduleHelloDeadline(deadline: number): Promise<void> {
    const current = await this.ctx.storage.getAlarm();
    if (current === null || current > deadline) await this.ctx.storage.setAlarm(deadline);
  }

  private async handleHello(ws: WebSocket, token: string): Promise<void> {
    const tokenHash = await hashToken(token);
    const store = this.store();
    const storedHash = store.hasPetTable() ? store.loadTokenHash() : null;
    if (storedHash === null) {
      // 연결한 뒤 hello 전에 펫이 지워진 경우
      endConnection(ws, 'PET_NOT_FOUND', WS_CLOSE_NORMAL, 'pet not found');
      return;
    }
    if (!timingSafeEqual(storedHash, tokenHash)) {
      endConnection(ws, 'UNAUTHORIZED', WS_CLOSE_POLICY, 'unauthorized');
      return;
    }
    ws.serializeAttachment({
      authed: true,
      connectedAt: readAttachment(ws).connectedAt,
    } satisfies SocketAttachment);
    sendAll(ws, messagesAfterHello(store));
  }

  private handleGameMessage(message: Exclude<ClientMessage, { type: 'hello' }>): ServerMessage[] {
    const store = this.store();
    switch (message.type) {
      case 'act':
        return handleAct(store, message, this.gameContext());
      case 'ackSettlement':
        return handleAckSettlement(store, message);
      case 'seniorChoice':
        return handleSeniorChoice(store, message.choice);
      case 'debug':
        return this.env.DEBUG === 'true'
          ? handleDebug(store, message)
          : [errorMessage('BAD_MESSAGE')];
    }
  }
}
