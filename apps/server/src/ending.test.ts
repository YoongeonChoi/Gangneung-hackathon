import { describe, expect, it } from 'vitest';
import {
  BALANCE,
  advanceBrokenSettlement,
  markSeniorPromptIfDue,
  type ActionType,
  type Pet,
} from '@grooming/shared';
import {
  handleSeniorChoice,
  messagesAfterSettlement,
  messagesAfterState,
  type EndingStore,
} from './ending.js';
import { parseStoredPet, toActionCounts } from './db.js';

function makePet(overrides: Partial<Pet> = {}): Pet {
  return {
    id: '6f1c2b1e-8a4d-4c1e-9f7a-2d3b4c5d6e7f',
    name: '테스트',
    createdAt: 0,
    color: { tier: 'common', value: '#F5E6CC' },
    stats: { hunger: 50, happiness: 50, cleanliness: 50, friendship: 64 },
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
    ...overrides,
  };
}

class MemoryStore implements EndingStore {
  saved: Pet[] = [];
  constructor(
    private pet: Pet | null,
    private counts: Partial<Record<ActionType, number>> = {},
  ) {}
  loadPet(): Pet | null {
    return this.pet;
  }
  savePet(pet: Pet): void {
    this.pet = pet;
    this.saved.push(pet);
  }
  countSuccessfulActions(): Partial<Record<ActionType, number>> {
    return this.counts;
  }
}

const SENIOR_PROMPT_DAY = BALANCE.stages.matureUntil + BALANCE.seniorPromptEvery + 1;

describe('handleSeniorChoice', () => {
  it('release: 저장 후 state → ending(released) 순서로 보낸다', () => {
    const store = new MemoryStore(
      makePet({ stage: 'senior', day: SENIOR_PROMPT_DAY, seniorPromptPending: true }),
      { feed: 3, play: 7 },
    );
    const messages = handleSeniorChoice(store, 'release');

    expect(store.saved).toHaveLength(1);
    expect(store.saved[0]?.status).toBe('released');
    expect(messages.map((m) => m.type)).toEqual(['state', 'ending']);
    expect(messages[1]).toEqual({
      type: 'ending',
      kind: 'released',
      summary: { days: SENIOR_PROMPT_DAY - 1, friendship: 64, topAction: 'play' },
    });
  });

  it('continue: 대기만 풀고 state만 보낸다', () => {
    const store = new MemoryStore(
      makePet({ stage: 'senior', day: SENIOR_PROMPT_DAY, seniorPromptPending: true }),
    );
    const messages = handleSeniorChoice(store, 'continue');
    expect(messages).toHaveLength(1);
    expect(messages[0]?.type).toBe('state');
    expect(store.saved[0]?.seniorPromptPending).toBe(false);
    expect(store.saved[0]?.status).toBe('alive');
  });

  it('대기 중이 아니면 저장하지 않고 최신 state를 돌려준다', () => {
    const pet = makePet();
    const store = new MemoryStore(pet);
    expect(handleSeniorChoice(store, 'release')).toEqual([{ type: 'state', pet }]);
    expect(store.saved).toHaveLength(0);
  });

  it('끝난 펫이면 PET_NOT_ACTIVE, 펫이 없으면 INTERNAL', () => {
    const ended = new MemoryStore(makePet({ status: 'left', seniorPromptPending: true }));
    expect(handleSeniorChoice(ended, 'release')[0]).toMatchObject({
      type: 'error',
      code: 'PET_NOT_ACTIVE',
    });
    expect(handleSeniorChoice(new MemoryStore(null), 'continue')[0]).toMatchObject({
      type: 'error',
      code: 'INTERNAL',
    });
  });
});

describe('messagesAfterSettlement', () => {
  it('broken 진입 후 정산 기준 횟수째에 ending(left)을 보낸다', () => {
    const store = new MemoryStore(null, { alone: 2 });
    let before = makePet({ mood: 'broken', day: 30 });
    for (let i = 1; i <= BALANCE.mood.leaveAfterBrokenSettlements; i += 1) {
      const after = { ...advanceBrokenSettlement(before), day: before.day + 1 };
      const messages = messagesAfterSettlement(store, before, after);
      if (i < BALANCE.mood.leaveAfterBrokenSettlements) {
        expect(messages).toEqual([]);
      } else {
        expect(messages).toEqual([
          {
            type: 'ending',
            kind: 'left',
            summary: { days: after.day - 1, friendship: 64, topAction: 'alone' },
          },
        ]);
      }
      before = after;
    }
  });

  it('선택 대기가 새로 켜진 정산에서만 seniorPrompt를 보낸다', () => {
    const store = new MemoryStore(null);
    const before = makePet({ stage: 'senior', day: SENIOR_PROMPT_DAY - 1 });
    const after = markSeniorPromptIfDue({ ...before, day: SENIOR_PROMPT_DAY });
    expect(messagesAfterSettlement(store, before, after)).toEqual([{ type: 'seniorPrompt' }]);
    expect(messagesAfterSettlement(store, after, after)).toEqual([]);
  });
});

describe('messagesAfterState', () => {
  it('끝난 펫에 재접속하면 엔딩을 다시 보내고, 살아 있으면 보내지 않는다', () => {
    const store = new MemoryStore(null);
    expect(messagesAfterState(store, makePet())).toEqual([]);
    expect(messagesAfterState(store, makePet({ status: 'released', day: 5 }))).toEqual([
      { type: 'ending', kind: 'released', summary: { days: 4, friendship: 64, topAction: null } },
    ]);
  });
});

describe('db 헬퍼', () => {
  it('예전에 저장된 펫 JSON에 seniorPromptPending이 없으면 false로 채운다', () => {
    const legacy: Partial<Pet> = makePet();
    delete legacy.seniorPromptPending;
    expect(parseStoredPet(JSON.stringify(legacy)).seniorPromptPending).toBe(false);
    const pending = makePet({ seniorPromptPending: true });
    expect(parseStoredPet(JSON.stringify(pending)).seniorPromptPending).toBe(true);
  });

  it('action_log 집계에서 알 수 없는 행동 이름은 버린다', () => {
    expect(
      toActionCounts([
        { action: 'feed', n: 4 },
        { action: 'dance', n: 9 },
        { action: 'wash', n: 1 },
      ]),
    ).toEqual({ feed: 4, wash: 1 });
  });
});
