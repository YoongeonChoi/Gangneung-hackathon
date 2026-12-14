import { describe, expect, it } from 'vitest';
import type { Pet, ServerMessage } from '@grooming/shared';
import {
  GameSocket,
  SOCKET_TIMING,
  reconnectDelay,
  type SocketStatus,
  type Timers,
  type WebSocketLike,
} from './gameSocket.js';
import { getPetSocketUrl } from './petApi.js';

class FakeSocket implements WebSocketLike {
  readyState = 0;
  sent: string[] = [];
  closedWith: number | null = null;
  onopen: WebSocketLike['onopen'] = null;
  onmessage: WebSocketLike['onmessage'] = null;
  onclose: WebSocketLike['onclose'] = null;
  onerror: WebSocketLike['onerror'] = null;

  constructor(readonly url: string) {}

  send(data: string): void {
    this.sent.push(data);
  }
  close(code = 1000): void {
    this.closedWith = code;
    this.readyState = 3;
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(data: unknown): void {
    this.onmessage?.({ data: typeof data === 'string' ? data : JSON.stringify(data) });
  }
  drop(code = 1006): void {
    this.readyState = 3;
    this.onclose?.({ code });
  }
}

/** 시간을 직접 돌리는 타이머 */
class ManualTimers implements Timers {
  now = 0;
  private nextId = 1;
  private tasks = new Map<number, { at: number; fn: () => void; every?: number }>();

  setTimeout(fn: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.now + ms, fn });
    return id;
  }
  clearTimeout(id: unknown): void {
    this.tasks.delete(id as number);
  }
  setInterval(fn: () => void, ms: number): unknown {
    const id = this.nextId++;
    this.tasks.set(id, { at: this.now + ms, fn, every: ms });
    return id;
  }
  clearInterval(id: unknown): void {
    this.tasks.delete(id as number);
  }
  advance(ms: number): void {
    const end = this.now + ms;
    for (;;) {
      const due = [...this.tasks].filter(([, t]) => t.at <= end).sort((a, b) => a[1].at - b[1].at);
      const first = due[0];
      if (!first) break;
      const [id, task] = first;
      this.now = task.at;
      if (task.every) task.at += task.every;
      else this.tasks.delete(id);
      task.fn();
    }
    this.now = end;
  }
  pending(): number {
    return this.tasks.size;
  }
}

const PET = {
  id: '6f1c2b1e-8a4d-4c1e-9f7a-2d3b4c5d6e7f',
  name: '테스트',
  createdAt: 0,
  color: { tier: 'common', value: '#F5E6CC' },
  stats: { hunger: 50, happiness: 50, cleanliness: 50, friendship: 50 },
  stamina: 100,
  mood: 'angry',
  annoyedStreak: 0,
  brokenSettlements: 0,
  day: 1,
  slot: 'morning',
  stage: 'infant',
  status: 'alive',
  skipNextSlot: false,
  settlementPending: false,
  seniorPromptPending: false,
  hasVoice: false,
} satisfies Pet;

function setup() {
  const sockets: FakeSocket[] = [];
  const timers = new ManualTimers();
  const statuses: SocketStatus[] = [];
  const messages: ServerMessage[] = [];
  const socket = new GameSocket({
    url: 'ws://test/pets/1/ws',
    token: 'secret',
    onMessage: (m) => messages.push(m),
    onStatus: (s) => statuses.push(s),
    createSocket: (url) => {
      const s = new FakeSocket(url);
      sockets.push(s);
      return s;
    },
    timers,
    random: () => 0.5, // 지터 0
  });
  const last = (): FakeSocket => {
    const s = sockets[sockets.length - 1];
    if (!s) throw new Error('소켓 없음');
    return s;
  };
  return { socket, sockets, timers, statuses, messages, last };
}

describe('reconnectDelay', () => {
  it('1s, 2s, 4s … 최대 30s로 늘어난다', () => {
    const mid = () => 0.5;
    expect([0, 1, 2, 3, 4, 5, 6].map((n) => reconnectDelay(n, mid))).toEqual([
      1000, 2000, 4000, 8000, 16000, 30000, 30000,
    ]);
  });

  it('지터는 ±20% 안이다', () => {
    const { reconnectJitter } = SOCKET_TIMING;
    expect(reconnectDelay(2, () => 0)).toBe(4000 * (1 - reconnectJitter));
    expect(reconnectDelay(2, () => 0.999_999)).toBeLessThanOrEqual(4000 * (1 + reconnectJitter));
  });
});

describe('GameSocket', () => {
  it('열리면 hello를 보내고, state를 받으면 open이 된다', () => {
    const { socket, statuses, messages, last } = setup();
    socket.start();
    expect(statuses).toEqual(['connecting']);
    last().open();
    expect(JSON.parse(last().sent[0] ?? '')).toEqual({ type: 'hello', token: 'secret' });
    last().receive({ type: 'state', pet: PET });
    expect(statuses).toEqual(['connecting', 'open']);
    expect(messages).toEqual([{ type: 'state', pet: PET }]);
  });

  it('30초마다 ping을 보내고 pong·형식이 틀린 메시지는 넘기지 않는다', () => {
    const { socket, timers, messages, last } = setup();
    socket.start();
    last().open();
    timers.advance(SOCKET_TIMING.heartbeatMs * 2);
    expect(last().sent.filter((d) => d === 'ping')).toHaveLength(2);
    last().receive('pong');
    last().receive('{"type":"state"}');
    last().receive('not json');
    expect(messages).toHaveLength(0);
  });

  it('끊기면 백오프로 다시 연결하고 다시 hello를 보낸다', () => {
    const { socket, sockets, timers, statuses, last } = setup();
    socket.start();
    last().open();
    last().drop();
    expect(statuses.at(-1)).toBe('reconnecting');
    timers.advance(999);
    expect(sockets).toHaveLength(1);
    timers.advance(1);
    expect(sockets).toHaveLength(2);
    last().drop();
    timers.advance(1999);
    expect(sockets).toHaveLength(2);
    timers.advance(1);
    expect(sockets).toHaveLength(3);
    last().open();
    expect(JSON.parse(last().sent[0] ?? '').type).toBe('hello');
  });

  it('state를 받으면 백오프를 처음부터 다시 센다', () => {
    const { socket, sockets, timers, last } = setup();
    socket.start();
    last().drop();
    timers.advance(1000);
    last().drop();
    timers.advance(2000);
    last().open();
    last().receive({ type: 'state', pet: PET });
    last().drop();
    timers.advance(1000);
    expect(sockets).toHaveLength(4);
  });

  it('UNAUTHORIZED를 받으면 다시 연결하지 않는다', () => {
    const { socket, sockets, timers, statuses, messages, last } = setup();
    socket.start();
    last().open();
    last().receive({ type: 'error', code: 'UNAUTHORIZED', message: '접속 정보가 맞지 않아요' });
    last().drop(1008);
    timers.advance(60_000);
    expect(sockets).toHaveLength(1);
    expect(statuses.at(-1)).toBe('closed');
    expect(messages[0]).toMatchObject({ code: 'UNAUTHORIZED' });
  });

  it('PET_NOT_FOUND를 받으면 다시 연결하지 않는다 (지워진 펫)', () => {
    const { socket, sockets, timers, statuses, messages, last } = setup();
    socket.start();
    last().open();
    last().receive({ type: 'error', code: 'PET_NOT_FOUND', message: '펫을 찾을 수 없어요' });
    last().drop(1000);
    timers.advance(60_000);
    expect(sockets).toHaveLength(1);
    expect(statuses.at(-1)).toBe('closed');
    expect(messages[0]).toMatchObject({ code: 'PET_NOT_FOUND' });
  });

  it('send는 열려 있을 때만 보낸다', () => {
    const { socket, last } = setup();
    socket.start();
    expect(socket.send({ type: 'ackSettlement', day: 1 })).toBe(false);
    last().open();
    expect(socket.send({ type: 'ackSettlement', day: 1 })).toBe(true);
    expect(last().sent.at(-1)).toBe('{"type":"ackSettlement","day":1}');
  });

  it('close하면 타이머를 지우고 다시 연결하지 않는다', () => {
    const { socket, sockets, timers, statuses, last } = setup();
    socket.start();
    last().open();
    socket.close();
    expect(last().closedWith).toBe(1000);
    expect(timers.pending()).toBe(0);
    timers.advance(60_000);
    expect(sockets).toHaveLength(1);
    expect(statuses.at(-1)).toBe('closed');
  });
});

describe('getPetSocketUrl', () => {
  it('http는 ws, https는 wss로 바꾼다', () => {
    expect(getPetSocketUrl('abc', 'http://localhost:8787')).toBe('ws://localhost:8787/pets/abc/ws');
    expect(getPetSocketUrl('abc', 'https://api.groomingonline.site')).toBe(
      'wss://api.groomingonline.site/pets/abc/ws',
    );
  });
});
