import { describe, expect, it } from 'vitest';
import {
  BALANCE,
  CONNECTION_ENDING_ERROR_CODES,
  ERROR_MESSAGES,
  actionTypeSchema,
  clientMessageSchema,
  errorCodeSchema,
  growthEventIdSchema,
  isConnectionEndingError,
  mulberry32,
  parseClientMessage,
  parseServerMessage,
  penaltyEventIdSchema,
  petSchema,
  rollPet,
  serverMessageSchema,
  type Pet,
} from './index.js';

const REQUEST_ID = '6f1c2b1e-8a4d-4c1e-9f7a-2d3b4c5d6e7f';

function makePet(): Pet {
  return rollPet({
    id: REQUEST_ID,
    name: '테스트',
    hasVoice: false,
    now: 1_700_000_000_000,
    rng: mulberry32(7),
  });
}

describe('스키마와 balance.ts의 목록이 같다', () => {
  it('행동 목록은 balance.actions 키와 순서까지 같다', () => {
    expect(Object.keys(BALANCE.actions)).toEqual(actionTypeSchema.options);
  });

  it('불이익 이벤트 id는 balance.penaltyEvents 키와 같다', () => {
    expect(Object.keys(BALANCE.penaltyEvents)).toEqual(penaltyEventIdSchema.options);
  });

  it('성장 이벤트 id는 balance.growthEvents 좋음+나쁨 키와 같다', () => {
    expect([
      ...Object.keys(BALANCE.growthEvents.good),
      ...Object.keys(BALANCE.growthEvents.bad),
    ]).toEqual(growthEventIdSchema.options);
  });

  it('모든 오류 코드에 기본 문구가 있다', () => {
    for (const code of errorCodeSchema.options) {
      expect(ERROR_MESSAGES[code].length).toBeGreaterThan(0);
    }
  });

  it('연결을 끝내는 오류는 토큰 불일치와 없는 펫이다', () => {
    expect(CONNECTION_ENDING_ERROR_CODES).toEqual(['UNAUTHORIZED', 'PET_NOT_FOUND']);
    expect(isConnectionEndingError('PET_NOT_FOUND')).toBe(true);
    expect(isConnectionEndingError('WRONG_SLOT')).toBe(false);
    expect(
      serverMessageSchema.safeParse({ type: 'error', code: 'PET_NOT_FOUND', message: 'x' }).success,
    ).toBe(true);
  });
});

describe('클라이언트 → 서버 메시지', () => {
  it('hello, act, ackSettlement, seniorChoice를 받는다', () => {
    const ok = [
      { type: 'hello', token: 'abc' },
      { type: 'act', action: 'feed', requestId: REQUEST_ID },
      { type: 'ackSettlement', day: 3 },
      { type: 'seniorChoice', choice: 'continue' },
    ];
    for (const message of ok) {
      expect(clientMessageSchema.safeParse(message).success).toBe(true);
    }
  });

  it('형식이 틀리면 거절한다', () => {
    const bad = [
      { type: 'hello', token: '' },
      { type: 'act', action: 'dance', requestId: REQUEST_ID },
      { type: 'act', action: 'feed', requestId: 'not-a-uuid' },
      { type: 'act', action: 'feed' },
      { type: 'ackSettlement', day: 0 },
      { type: 'ackSettlement', day: 1.5 },
      { type: 'state' },
      'ping',
      null,
    ];
    for (const message of bad) {
      expect(clientMessageSchema.safeParse(message).success).toBe(false);
    }
  });

  it('debug는 cmd마다 맞는 arg만 받는다', () => {
    expect(clientMessageSchema.safeParse({ type: 'debug', cmd: 'skipDays', arg: 5 }).success).toBe(
      true,
    );
    expect(
      clientMessageSchema.safeParse({ type: 'debug', cmd: 'setMood', arg: 'annoyed' }).success,
    ).toBe(true);
    expect(
      clientMessageSchema.safeParse({ type: 'debug', cmd: 'forceEvent', arg: 'escapePen' }).success,
    ).toBe(true);

    expect(
      clientMessageSchema.safeParse({ type: 'debug', cmd: 'skipDays', arg: 'annoyed' }).success,
    ).toBe(false);
    expect(
      clientMessageSchema.safeParse({
        type: 'debug',
        cmd: 'skipDays',
        arg: BALANCE.debug.maxSkipDays + 1,
      }).success,
    ).toBe(false);
    expect(clientMessageSchema.safeParse({ type: 'debug', cmd: 'setMood', arg: 3 }).success).toBe(
      false,
    );
  });

  it('parseClientMessage는 JSON이 아닌 문자열(하트비트 등)에 null을 돌려준다', () => {
    expect(parseClientMessage('ping')).toBeNull();
    expect(parseClientMessage('{"type":"hello"}')).toBeNull();
    expect(parseClientMessage('{"type":"hello","token":"t"}')).toEqual({
      type: 'hello',
      token: 't',
    });
  });
});

describe('서버 → 클라이언트 메시지', () => {
  it('rollPet 결과는 petSchema를 통과한다', () => {
    expect(petSchema.safeParse(makePet()).success).toBe(true);
  });

  it('범위를 벗어난 스탯이나 알 수 없는 기분은 거절한다', () => {
    const pet = makePet();
    expect(petSchema.safeParse({ ...pet, stamina: 101 }).success).toBe(false);
    expect(petSchema.safeParse({ ...pet, stats: { ...pet.stats, hunger: -1 } }).success).toBe(
      false,
    );
    expect(petSchema.safeParse({ ...pet, mood: 'sleepy' }).success).toBe(false);
  });

  it('state, actionResult, settlement, seniorPrompt, ending, error를 받는다', () => {
    const pet = makePet();
    const ok = [
      { type: 'state', pet },
      {
        type: 'actionResult',
        requestId: REQUEST_ID,
        action: 'feed',
        refused: false,
        deltas: { hunger: 20, friendship: 3, stamina: -5 },
        pet,
      },
      {
        type: 'actionResult',
        requestId: REQUEST_ID,
        action: 'play',
        refused: true,
        skipped: true,
        deltas: {},
        pet,
      },
      {
        type: 'actionResult',
        requestId: REQUEST_ID,
        action: 'snack',
        refused: false,
        deltas: { happiness: 5 },
        penaltyEvent: 'mudRoll',
        pet,
      },
      {
        type: 'settlement',
        day: 1,
        before: pet,
        after: { ...pet, day: 2 },
        events: ['sunNap'],
        moodChanged: false,
      },
      { type: 'seniorPrompt' },
      { type: 'ending', kind: 'left', summary: { days: 9, friendship: 3, topAction: null } },
      { type: 'error', code: 'WRONG_SLOT', message: ERROR_MESSAGES.WRONG_SLOT },
    ];
    for (const message of ok) {
      expect(serverMessageSchema.safeParse(message).success).toBe(true);
    }
  });

  it('settlement 이벤트에는 성장 이벤트만, actionResult 불이익에는 불이익 이벤트만 온다', () => {
    const pet = makePet();
    expect(
      serverMessageSchema.safeParse({
        type: 'settlement',
        day: 1,
        before: pet,
        after: pet,
        events: ['spillBowl'],
        moodChanged: false,
      }).success,
    ).toBe(false);
    expect(
      serverMessageSchema.safeParse({
        type: 'actionResult',
        requestId: REQUEST_ID,
        action: 'feed',
        refused: false,
        deltas: {},
        penaltyEvent: 'cold',
        pet,
      }).success,
    ).toBe(false);
  });

  it('parseServerMessage는 pong과 알 수 없는 오류 코드에 null을 돌려준다', () => {
    expect(parseServerMessage('pong')).toBeNull();
    expect(parseServerMessage('{"type":"error","code":"NOPE","message":""}')).toBeNull();
    expect(parseServerMessage('{"type":"seniorPrompt"}')).toEqual({ type: 'seniorPrompt' });
  });
});
