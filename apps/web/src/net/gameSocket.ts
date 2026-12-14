import {
  HEARTBEAT_PING,
  HEARTBEAT_PONG,
  isConnectionEndingError,
  parseServerMessage,
  type ClientMessage,
  type ServerMessage,
} from '@grooming/shared';

/** 연결 규칙 (ARCHITECTURE 5장 신뢰성 규칙) */
export const SOCKET_TIMING = {
  reconnectBaseMs: 1000,
  reconnectMaxMs: 30_000,
  /** 재연결 간격 지터 ±20% */
  reconnectJitter: 0.2,
  heartbeatMs: 30_000,
} as const;

const WS_OPEN = 1;
const WS_CLOSE_NORMAL = 1000;

/** connecting: 처음 연결 중 / open: state를 받음 / reconnecting: 끊겨서 다시 시도 중 / closed: 멈춤 */
export type SocketStatus = 'connecting' | 'open' | 'reconnecting' | 'closed';

/** 브라우저 WebSocket 중 쓰는 부분 (테스트에서 가짜로 바꾼다) */
export interface WebSocketLike {
  readonly readyState: number;
  send(data: string): void;
  close(code?: number, reason?: string): void;
  onopen: ((event: unknown) => void) | null;
  onmessage: ((event: { data: unknown }) => void) | null;
  onclose: ((event: { code: number }) => void) | null;
  onerror: ((event: unknown) => void) | null;
}

export interface Timers {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(id: unknown): void;
  setInterval(fn: () => void, ms: number): unknown;
  clearInterval(id: unknown): void;
}

export interface GameSocketOptions {
  url: string;
  token: string;
  onMessage: (message: ServerMessage) => void;
  onStatus: (status: SocketStatus) => void;
  createSocket?: (url: string) => WebSocketLike;
  timers?: Timers;
  random?: () => number;
}

const browserTimers: Timers = {
  setTimeout: (fn, ms) => globalThis.setTimeout(fn, ms),
  clearTimeout: (id) => globalThis.clearTimeout(id as ReturnType<typeof setTimeout>),
  setInterval: (fn, ms) => globalThis.setInterval(fn, ms),
  clearInterval: (id) => globalThis.clearInterval(id as ReturnType<typeof setInterval>),
};

/** attempt번째(0부터) 재연결까지 기다릴 시간: 1s, 2s, 4s … 최대 30s, ±20% */
export function reconnectDelay(attempt: number, random: () => number = Math.random): number {
  const { reconnectBaseMs, reconnectMaxMs, reconnectJitter } = SOCKET_TIMING;
  const base = Math.min(reconnectMaxMs, reconnectBaseMs * 2 ** attempt);
  const jitter = 1 + (random() * 2 - 1) * reconnectJitter;
  return Math.round(base * jitter);
}

/**
 * 게임 WebSocket. 열리면 hello를 보내고, 끊기면 지수 백오프로 다시 연결한다.
 * 받은 문자열은 공용 스키마로 검사해 통과한 메시지만 넘긴다. 연결을 끝내는 오류
 * (토큰 불일치 UNAUTHORIZED, 지워진 펫 PET_NOT_FOUND)를 받으면 다시 연결하지 않는다.
 */
export class GameSocket {
  private socket: WebSocketLike | null = null;
  private attempt = 0;
  private stopped = false;
  private heartbeat: unknown = null;
  private retry: unknown = null;
  private readonly timers: Timers;
  private readonly random: () => number;
  private readonly createSocket: (url: string) => WebSocketLike;

  constructor(private readonly options: GameSocketOptions) {
    this.timers = options.timers ?? browserTimers;
    this.random = options.random ?? Math.random;
    this.createSocket =
      options.createSocket ?? ((url) => new WebSocket(url) as unknown as WebSocketLike);
  }

  start(): void {
    this.stopped = false;
    this.connect();
  }

  /** 열려 있으면 보내고 true, 아니면 false (요청은 버려진다) */
  send(message: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== WS_OPEN) return false;
    this.socket.send(JSON.stringify(message));
    return true;
  }

  /** 다시 연결하지 않고 닫는다 */
  close(): void {
    this.stopped = true;
    this.clearTimers();
    const socket = this.socket;
    this.socket = null;
    if (socket) {
      socket.onclose = null;
      socket.close(WS_CLOSE_NORMAL);
    }
    this.options.onStatus('closed');
  }

  private connect(): void {
    this.options.onStatus(this.attempt === 0 ? 'connecting' : 'reconnecting');
    const socket = this.createSocket(this.options.url);
    this.socket = socket;

    socket.onopen = () => {
      socket.send(JSON.stringify({ type: 'hello', token: this.options.token }));
      this.heartbeat = this.timers.setInterval(() => {
        if (socket.readyState === WS_OPEN) socket.send(HEARTBEAT_PING);
      }, SOCKET_TIMING.heartbeatMs);
    };

    socket.onmessage = (event) => {
      if (typeof event.data !== 'string' || event.data === HEARTBEAT_PONG) return;
      const message = parseServerMessage(event.data);
      if (!message) return;
      if (message.type === 'state') {
        this.attempt = 0;
        this.options.onStatus('open');
      }
      if (message.type === 'error' && isConnectionEndingError(message.code)) {
        this.stopped = true;
      }
      this.options.onMessage(message);
    };

    socket.onclose = () => {
      this.clearTimers();
      if (this.socket === socket) this.socket = null;
      if (this.stopped) {
        this.options.onStatus('closed');
        return;
      }
      const delay = reconnectDelay(this.attempt, this.random);
      this.attempt += 1;
      this.options.onStatus('reconnecting');
      this.retry = this.timers.setTimeout(() => this.connect(), delay);
    };

    // 오류 뒤에는 항상 close가 따라오므로 재연결은 onclose에서만 한다
    socket.onerror = () => undefined;
  }

  private clearTimers(): void {
    if (this.heartbeat !== null) this.timers.clearInterval(this.heartbeat);
    if (this.retry !== null) this.timers.clearTimeout(this.retry);
    this.heartbeat = null;
    this.retry = null;
  }
}
