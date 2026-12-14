import { describe, expect, it } from 'vitest';
import {
  BALANCE,
  mulberry32,
  serverMessageSchema,
  type ActionType,
  type Pet,
  type ServerMessage,
} from '@grooming/shared';
import { toActionCounts } from './db.js';
import {
  handleAckSettlement,
  handleAct,
  handleDebug,
  messagesAfterHello,
  type ActionLogEntry,
  type DailyLogEntry,
  type GameContext,
  type GameStore,
} from './game.js';

const PET_ID = '6f1c2b1e-8a4d-4c1e-9f7a-2d3b4c5d6e7f';
let requestCounter = 0;

function nextRequestId(): string {
  requestCounter += 1;
  return `00000000-0000-4000-8000-${requestCounter.toString(16).padStart(12, '0')}`;
}

function makePet(overrides: Partial<Pet> = {}): Pet {
  return {
    id: PET_ID,
    name: '테스트',
    createdAt: 0,
    color: { tier: 'common', value: '#F5E6CC' },
    stats: { hunger: 80, happiness: 80, cleanliness: 80, friendship: 80 },
    stamina: 100,
    mood: 'happy',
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
    ...overrides,
  };
}

/** SQLite 대신 메모리에 저장하는 테스트용 저장소 */
class MemoryGameStore implements GameStore {
  savedPets: Pet[] = [];
  actionLog = new Map<string, ActionLogEntry & { response: string }>();
  dailyLog = new Map<number, DailyLogEntry>();

  constructor(private pet: Pet | null) {}

  transaction<T>(fn: () => T): T {
    return fn();
  }
  loadPet(): Pet | null {
    return this.pet;
  }
  savePet(pet: Pet): void {
    this.pet = pet;
    this.savedPets.push(pet);
  }
  countSuccessfulActions(): Partial<Record<ActionType, number>> {
    const counts = new Map<string, number>();
    for (const entry of this.actionLog.values()) {
      if (!entry.refused) counts.set(entry.action, (counts.get(entry.action) ?? 0) + 1);
    }
    return toActionCounts([...counts].map(([action, n]) => ({ action, n })));
  }
  findActionResponse(requestId: string): string | null {
    return this.actionLog.get(requestId)?.response ?? null;
  }
  insertActionLog(entry: ActionLogEntry): void {
    if (this.actionLog.has(entry.requestId)) throw new Error('UNIQUE constraint failed');
    this.actionLog.set(entry.requestId, { ...entry, response: '[]' });
  }
  setActionResponse(requestId: string, response: string): void {
    const entry = this.actionLog.get(requestId);
    if (entry) entry.response = response;
  }
  saveDailyLog(entry: DailyLogEntry): void {
    this.dailyLog.set(entry.day, entry);
  }
  loadDailyLog(day: number): DailyLogEntry | null {
    return this.dailyLog.get(day) ?? null;
  }
}

function ctx(seed = 1): GameContext {
  return { rng: mulberry32(seed), now: 1_700_000_000_000 };
}

function types(messages: ServerMessage[]): string[] {
  return messages.map((m) => m.type);
}

/** 서버가 보내는 메시지는 모두 공용 스키마를 통과해야 한다 */
function expectValid(messages: ServerMessage[]): void {
  for (const message of messages) {
    const parsed = serverMessageSchema.safeParse(message);
    expect(parsed.success, JSON.stringify(parsed.error?.issues)).toBe(true);
  }
}

function act(store: GameStore, action: ActionType, seed = 1, requestId = nextRequestId()) {
  return handleAct(store, { type: 'act', action, requestId }, ctx(seed));
}

describe('handleAct', () => {
  it('오전 행동: actionResult 하나를 보내고 펫과 행동 기록을 저장한다', () => {
    const store = new MemoryGameStore(makePet());
    const requestId = nextRequestId();
    const messages = act(store, 'feed', 1, requestId);
    expectValid(messages);
    expect(types(messages)).toEqual(['actionResult']);
    const [result] = messages;
    if (result?.type !== 'actionResult') throw new Error('actionResult 아님');
    expect(result.requestId).toBe(requestId);
    expect(result.refused).toBe(false);
    expect(result.deltas).toEqual({ stamina: -5, hunger: 20, friendship: 3 });
    expect(result.pet.slot).toBe('afternoon');
    expect(store.loadPet()).toEqual(result.pet);
    expect(store.actionLog.get(requestId)).toMatchObject({
      day: 1,
      slot: 'morning',
      refused: false,
    });
  });

  it('같은 requestId는 다시 계산하지 않고 저장된 결과를 그대로 보낸다', () => {
    const store = new MemoryGameStore(makePet());
    const requestId = nextRequestId();
    const first = act(store, 'feed', 1, requestId);
    const saves = store.savedPets.length;
    const again = act(store, 'feed', 99, requestId);
    expect(again).toEqual(first);
    expect(store.savedPets.length).toBe(saves);
    expect(store.actionLog.size).toBe(1);
  });

  it('검증 오류는 requestId를 붙여 보내고 아무것도 저장하지 않는다', () => {
    const store = new MemoryGameStore(makePet({ slot: 'afternoon' }));
    const requestId = nextRequestId();
    const messages = act(store, 'sleep', 1, requestId);
    expectValid(messages);
    expect(messages).toEqual([
      {
        type: 'error',
        code: 'WRONG_SLOT',
        message: '오전에만 할 수 있어요',
        requestId,
      },
    ]);
    expect(store.savedPets).toHaveLength(0);
    expect(store.actionLog.size).toBe(0);
  });

  it('체력이 모자라면 NOT_ENOUGH_STAMINA', () => {
    const store = new MemoryGameStore(makePet({ stamina: 3 }));
    expect(act(store, 'feed')[0]).toMatchObject({ type: 'error', code: 'NOT_ENOUGH_STAMINA' });
  });

  it('오후 행동: actionResult(정산 전 펫) → settlement를 보내고 daily_log를 남긴다', () => {
    const store = new MemoryGameStore(makePet({ slot: 'afternoon', day: 4 }));
    const messages = act(store, 'alone');
    expectValid(messages);
    expect(types(messages)).toEqual(['actionResult', 'settlement']);
    const [result, settlement] = messages;
    if (result?.type !== 'actionResult' || settlement?.type !== 'settlement') {
      throw new Error('메시지 순서가 다름');
    }
    expect(result.pet.slot).toBe('afternoon');
    expect(result.pet.day).toBe(4);
    expect(settlement.day).toBe(4);
    expect(settlement.before).toEqual(result.pet);
    expect(settlement.after.day).toBe(5);
    expect(settlement.after.settlementPending).toBe(true);
    expect(store.loadPet()).toEqual(settlement.after);
    expect(store.dailyLog.get(4)?.after).toEqual(settlement.after);
  });

  it('정산 확인 전에는 SETTLEMENT_PENDING', () => {
    const store = new MemoryGameStore(makePet({ settlementPending: true, day: 2 }));
    expect(act(store, 'feed')[0]).toMatchObject({ type: 'error', code: 'SETTLEMENT_PENDING' });
  });

  it('떠나는 정산이면 settlement 뒤에 ending(left)을 보내고, 요약에 이번 행동까지 센다', () => {
    const store = new MemoryGameStore(
      makePet({
        mood: 'broken',
        annoyedStreak: 3,
        brokenSettlements: BALANCE.mood.leaveAfterBrokenSettlements - 1,
        slot: 'afternoon',
        day: 9,
        stats: { hunger: 30, happiness: 30, cleanliness: 30, friendship: 12 },
      }),
    );
    store.insertActionLog({
      requestId: nextRequestId(),
      day: 1,
      slot: 'morning',
      action: 'play',
      refused: false,
      createdAt: 0,
    });
    const messages = act(store, 'feed');
    expectValid(messages);
    expect(types(messages)).toEqual(['actionResult', 'settlement', 'ending']);
    expect(messages[2]).toEqual({
      type: 'ending',
      kind: 'left',
      summary: { days: 9, friendship: 12, topAction: 'play' },
    });
  });

  it('노년기 선택 시점을 마친 정산이면 seniorPrompt를 이어 보낸다', () => {
    const day = BALANCE.stages.matureUntil + BALANCE.seniorPromptEvery;
    const store = new MemoryGameStore(makePet({ day, stage: 'senior', slot: 'afternoon' }));
    const messages = act(store, 'alone');
    expect(types(messages)).toEqual(['actionResult', 'settlement', 'seniorPrompt']);
    expect(store.loadPet()?.seniorPromptPending).toBe(true);
  });

  it('저장된 응답에는 정산과 뒤따른 메시지까지 들어 있어 재전송해도 같다', () => {
    const store = new MemoryGameStore(makePet({ slot: 'afternoon' }));
    const requestId = nextRequestId();
    const first = act(store, 'feed', 3, requestId);
    expect(act(store, 'feed', 3, requestId)).toEqual(first);
    expect(types(first)).toEqual(['actionResult', 'settlement']);
  });
});

describe('handleAckSettlement', () => {
  it('대기 중인 정산의 day가 맞으면 대기를 풀고 state를 보낸다', () => {
    const store = new MemoryGameStore(makePet({ day: 3, settlementPending: true }));
    const messages = handleAckSettlement(store, { type: 'ackSettlement', day: 2 });
    expect(types(messages)).toEqual(['state']);
    expect(store.loadPet()?.settlementPending).toBe(false);
  });

  it('day가 다르거나 대기 중이 아니면 바꾸지 않고 state만 보낸다', () => {
    const store = new MemoryGameStore(makePet({ day: 3, settlementPending: true }));
    expect(types(handleAckSettlement(store, { type: 'ackSettlement', day: 1 }))).toEqual(['state']);
    expect(store.loadPet()?.settlementPending).toBe(true);
    expect(store.savedPets).toHaveLength(0);

    const idle = new MemoryGameStore(makePet({ day: 3 }));
    expect(types(handleAckSettlement(idle, { type: 'ackSettlement', day: 2 }))).toEqual(['state']);
    expect(idle.savedPets).toHaveLength(0);
  });

  it('떠난 펫의 마지막 정산도 확인할 수 있다', () => {
    const store = new MemoryGameStore(makePet({ day: 7, status: 'left', settlementPending: true }));
    handleAckSettlement(store, { type: 'ackSettlement', day: 6 });
    expect(store.loadPet()?.settlementPending).toBe(false);
  });
});

describe('messagesAfterHello', () => {
  it('평소에는 state 하나', () => {
    const store = new MemoryGameStore(makePet());
    expect(types(messagesAfterHello(store))).toEqual(['state']);
  });

  it('정산 확인 대기 중이면 daily_log로 settlement를 다시 만들어 보낸다', () => {
    const store = new MemoryGameStore(makePet({ slot: 'afternoon', day: 20 }));
    const [, settlement] = act(store, 'alone');
    const messages = messagesAfterHello(store);
    expectValid(messages);
    expect(types(messages)).toEqual(['state', 'settlement']);
    expect(messages[1]).toEqual(settlement);
  });

  it('끝난 펫이면 state 뒤에 ending을 다시 보낸다', () => {
    const store = new MemoryGameStore(makePet({ status: 'released', day: 131 }));
    const messages = messagesAfterHello(store);
    expect(types(messages)).toEqual(['state', 'ending']);
    expect(messages[1]).toMatchObject({ kind: 'released', summary: { days: 130 } });
  });

  it('펫이 없으면 INTERNAL', () => {
    expect(messagesAfterHello(new MemoryGameStore(null))[0]).toMatchObject({ code: 'INTERNAL' });
  });
});

describe('handleDebug', () => {
  it('skipDays: 하루 감소·성장 이벤트 없이 날짜만 n번 넘기고 확인 대기는 켜지 않는다', () => {
    const start = makePet({ day: 25, stage: 'growing' });
    const store = new MemoryGameStore(start);
    const messages = handleDebug(store, { type: 'debug', cmd: 'skipDays', arg: 5 });
    expectValid(messages);
    const pet = store.loadPet();
    expect(pet?.day).toBe(30);
    expect(pet?.stats).toEqual(start.stats);
    expect(pet?.mood).toBe('happy');
    expect(pet?.slot).toBe('morning');
    expect(pet?.settlementPending).toBe(false);
    expect(store.dailyLog.size).toBe(5);
    expect(types(messages)).toEqual(['state']);
    expect([...store.dailyLog.values()].every((log) => log.events.length === 0)).toBe(true);
  });

  it('skipDays: 짜증 스탯이면 멘헤라를 거쳐 떠나고 ending을 보낸다', () => {
    const store = new MemoryGameStore(
      makePet({
        mood: 'annoyed',
        stats: { hunger: 20, happiness: 20, cleanliness: 20, friendship: 20 },
      }),
    );
    const messages = handleDebug(store, { type: 'debug', cmd: 'skipDays', arg: 50 });
    const settlements =
      BALANCE.mood.brokenAfterAnnoyedSettlements + BALANCE.mood.leaveAfterBrokenSettlements;
    expect(store.loadPet()).toMatchObject({ status: 'left', day: 1 + settlements });
    expect(types(messages)).toEqual(['state', 'ending']);
  });

  it('skipDays는 노년기 선택 시점에서 멈추고 seniorPrompt를 보낸다', () => {
    const due = BALANCE.stages.matureUntil + BALANCE.seniorPromptEvery;
    const store = new MemoryGameStore(makePet({ day: due - 2, stage: 'senior' }));
    const messages = handleDebug(store, { type: 'debug', cmd: 'skipDays', arg: 10 });
    expect(store.loadPet()?.day).toBe(due + 1);
    expect(types(messages)).toEqual(['state', 'seniorPrompt']);
  });

  it('setMood broken은 연속 짜증 수도 기준값으로 맞춘다', () => {
    const store = new MemoryGameStore(makePet());
    handleDebug(store, { type: 'debug', cmd: 'setMood', arg: 'broken' });
    expect(store.loadPet()).toMatchObject({
      mood: 'broken',
      annoyedStreak: BALANCE.mood.brokenAfterAnnoyedSettlements,
    });
  });

  it('forceEvent는 이벤트 효과를 바로 적용한다', () => {
    const store = new MemoryGameStore(makePet());
    handleDebug(store, { type: 'debug', cmd: 'forceEvent', arg: 'escapePen' });
    expect(store.loadPet()?.skipNextSlot).toBe(true);
    handleDebug(store, { type: 'debug', cmd: 'forceEvent', arg: 'cold' });
    expect(store.loadPet()?.stamina).toBe(60);
  });
});
