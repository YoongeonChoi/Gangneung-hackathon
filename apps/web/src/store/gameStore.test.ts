import { describe, expect, it } from 'vitest';
import type { ClientMessage, Pet, SettlementMessage } from '@grooming/shared';
import {
  createGameController,
  createGameStore,
  selectActionsLocked,
  selectEndingVisible,
  selectSeniorPromptOpen,
} from './gameStore.js';
import { PET_ANIM_MS, PET_REACTION_DELAY_MS } from '../scene/petMotion.js';

const REQUEST_ID = '00000000-0000-4000-8000-000000000001';

function makePet(overrides: Partial<Pet> = {}): Pet {
  return {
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
    ...overrides,
  };
}

function setup(options: { sendOk?: boolean } = {}) {
  const store = createGameStore();
  const sent: ClientMessage[] = [];
  const waits: number[] = [];
  const sounds: string[] = [];
  const loaded: Pet[] = [];
  const controller = createGameController(store, {
    send: (m) => {
      sent.push(m);
      return options.sendOk ?? true;
    },
    wait: async (ms) => {
      waits.push(ms);
      // 애니메이션 중 상태를 확인할 수 있도록 한 틱 쉰다
      await Promise.resolve();
    },
    sound: {
      playAction: (action, mood, refused) => sounds.push(`action:${action}:${mood}:${refused}`),
      playSettle: () => sounds.push('settle'),
      playEvent: (good) => sounds.push(`event:${good}`),
    },
    newRequestId: () => REQUEST_ID,
    onPetLoaded: (pet) => loaded.push(pet),
  });
  controller.setConnection('connected');
  return { store, controller, sent, waits, sounds, loaded };
}

function settlementOf(before: Pet, after: Pet, extra: Partial<SettlementMessage> = {}) {
  return {
    type: 'settlement',
    day: before.day,
    before,
    after,
    events: [],
    moodChanged: false,
    ...extra,
  } satisfies SettlementMessage;
}

describe('state', () => {
  it('서버가 보낸 펫을 그대로 저장하고 처음 한 번 울음소리를 준비한다', async () => {
    const { store, controller, loaded } = setup();
    const pet = makePet();
    await controller.receive({ type: 'state', pet });
    await controller.receive({ type: 'state', pet: makePet({ day: 2 }) });
    expect(store.getState().pet?.day).toBe(2);
    expect(store.getState().shown?.day).toBe(2);
    expect(loaded).toEqual([pet]);
  });
});

describe('행동', () => {
  it('act를 보내고 응답이 올 때까지 버튼을 잠근다', async () => {
    const { store, controller, sent } = setup();
    await controller.receive({ type: 'state', pet: makePet() });
    expect(controller.act('feed')).toBe(true);
    expect(sent).toEqual([{ type: 'act', action: 'feed', requestId: REQUEST_ID }]);
    expect(store.getState().busy).toBe(true);
    expect(controller.act('snack')).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it('화면 안내로 막힌 행동(오후 재우기·체력 부족)은 보내지 않는다', async () => {
    const { controller, sent } = setup();
    await controller.receive({ type: 'state', pet: makePet({ slot: 'afternoon', stamina: 3 }) });
    expect(controller.act('sleep')).toBe(false);
    expect(controller.act('feed')).toBe(false);
    expect(controller.act('alone')).toBe(true);
    expect(sent).toHaveLength(1);
  });

  it('연결이 끊겨 있으면 보내지 않는다', async () => {
    const { controller, sent } = setup();
    await controller.receive({ type: 'state', pet: makePet() });
    controller.setConnection('reconnecting');
    expect(controller.act('feed')).toBe(false);
    expect(sent).toHaveLength(0);
  });

  it('애니메이션이 끝난 뒤에 게이지(shown)를 바꾸고 토스트를 띄운다', async () => {
    const { store, controller, waits, sounds } = setup();
    const before = makePet();
    await controller.receive({ type: 'state', pet: before });
    controller.act('feed');
    const after = makePet({
      slot: 'afternoon',
      stamina: 95,
      stats: { ...before.stats, hunger: 80 },
    });
    const done = controller.receive({
      type: 'actionResult',
      requestId: REQUEST_ID,
      action: 'feed',
      refused: false,
      deltas: { hunger: 30, stamina: -5 },
      pet: after,
    });
    await Promise.resolve();
    await Promise.resolve();
    expect(store.getState().anim?.kind).toBe('feed');
    expect(store.getState().shown).toEqual(before);
    await done;
    expect(waits).toEqual([PET_ANIM_MS.feed + PET_REACTION_DELAY_MS]);
    expect(store.getState().shown).toEqual(after);
    expect(store.getState().anim).toBeNull();
    expect(store.getState().busy).toBe(false);
    expect(store.getState().toast?.text).toBe('배부름 +30  체력 -5');
    expect(sounds).toEqual(['action:feed:angry:false']);
  });

  it('거부는 refuse 동작과 메인페이지 문구, 자동 소모는 별도 문구', async () => {
    const { store, controller } = setup();
    await controller.receive({ type: 'state', pet: makePet() });
    await controller.receive({
      type: 'actionResult',
      requestId: REQUEST_ID,
      action: 'play',
      refused: true,
      deltas: {},
      pet: makePet({ slot: 'afternoon' }),
    });
    expect(store.getState().toast?.text).toBe('싫어! 오늘은 안 할래');
    await controller.receive({
      type: 'actionResult',
      requestId: REQUEST_ID,
      action: 'play',
      refused: true,
      skipped: true,
      deltas: {},
      pet: makePet({ slot: 'afternoon' }),
    });
    expect(store.getState().toast?.text).toBe('우리 탈출 소동 뒤라 이번 일과는 쉬어요');
  });

  it('불이익 이벤트는 "앗, 이벤트 이름"과 나쁜 이벤트 소리', async () => {
    const { store, controller, sounds } = setup();
    await controller.receive({ type: 'state', pet: makePet({ mood: 'annoyed' }) });
    await controller.receive({
      type: 'actionResult',
      requestId: REQUEST_ID,
      action: 'feed',
      refused: false,
      deltas: { hunger: 15 },
      penaltyEvent: 'spillBowl',
      pet: makePet({ mood: 'annoyed', slot: 'afternoon' }),
    });
    expect(store.getState().toast?.text).toBe('앗, 밥그릇 엎기');
    expect(sounds).toContain('event:false');
  });

  it('오류를 받으면 잠금을 풀고 문구를 띄운다', async () => {
    const { store, controller } = setup();
    await controller.receive({ type: 'state', pet: makePet() });
    controller.act('feed');
    await controller.receive({
      type: 'error',
      code: 'SETTLEMENT_PENDING',
      message: '정산을 먼저 확인해 주세요',
      requestId: REQUEST_ID,
    });
    expect(store.getState().busy).toBe(false);
    expect(store.getState().toast?.text).toBe('정산을 먼저 확인해 주세요');
  });

  it('UNAUTHORIZED면 연결을 닫힌 것으로 두고 이유를 남긴다', async () => {
    const { store, controller } = setup();
    expect(store.getState().blockedBy).toBeNull();
    await controller.receive({ type: 'error', code: 'UNAUTHORIZED', message: '' });
    expect(store.getState().connection).toBe('closed');
    expect(store.getState().blockedBy).toBe('UNAUTHORIZED');
    expect(store.getState().toast?.text).toBe('접속 정보가 맞지 않아요');
  });

  it('PET_NOT_FOUND면 연결을 닫힌 것으로 두고 이유를 남긴다', async () => {
    const { store, controller } = setup();
    await controller.receive({ type: 'state', pet: makePet() });
    await controller.receive({ type: 'error', code: 'PET_NOT_FOUND', message: '' });
    expect(store.getState().connection).toBe('closed');
    expect(store.getState().blockedBy).toBe('PET_NOT_FOUND');
  });

  it('직접 연결을 닫으면(closed) 막힌 이유는 남지 않는다', () => {
    const { store, controller } = setup();
    controller.setConnection('closed');
    expect(store.getState().connection).toBe('closed');
    expect(store.getState().blockedBy).toBeNull();
  });
});

describe('정산', () => {
  it('오후 행동 → 정산: 잠금 유지, 정산 창, 닫으면 ackSettlement와 다음 날 모습', async () => {
    const { store, controller, sent, sounds } = setup();
    const evening = makePet({ slot: 'afternoon' });
    await controller.receive({ type: 'state', pet: evening });
    controller.act('alone');
    await controller.receive({
      type: 'actionResult',
      requestId: REQUEST_ID,
      action: 'alone',
      refused: false,
      deltas: { happiness: 25 },
      pet: evening,
    });
    expect(store.getState().busy).toBe(true);

    const nextDay = makePet({ day: 2, settlementPending: true });
    await controller.receive(settlementOf(evening, nextDay, { events: ['sunNap', 'cold'] }));
    expect(store.getState().settlement?.day).toBe(1);
    expect(store.getState().shown).toEqual(evening);
    expect(selectActionsLocked(store.getState())).toBe(true);
    expect(sounds).toContain('settle');
    expect(sounds).toContain('event:true');
    expect(sounds).toContain('event:false');

    controller.closeSettlement();
    expect(sent.at(-1)).toEqual({ type: 'ackSettlement', day: 1 });
    expect(store.getState().settlement).toBeNull();
    expect(store.getState().shown).toEqual(nextDay);

    await controller.receive({ type: 'state', pet: { ...nextDay, settlementPending: false } });
    expect(selectActionsLocked(store.getState())).toBe(false);
  });

  it('새로 고침 뒤(state → settlement)에는 정산 전 모습을 정산 창 뒤에 보여준다', async () => {
    const { store, controller } = setup();
    const evening = makePet({ day: 4, slot: 'afternoon' });
    const nextDay = makePet({ day: 5, settlementPending: true });
    await controller.receive({ type: 'state', pet: nextDay });
    await controller.receive(settlementOf(evening, nextDay));
    expect(store.getState().shown).toEqual(evening);
    // 재연결로 state가 다시 와도 정산 창 뒤 모습은 그대로
    await controller.receive({ type: 'state', pet: nextDay });
    expect(store.getState().shown).toEqual(evening);
    expect(store.getState().settlement).not.toBeNull();
  });
});

describe('노년기·엔딩', () => {
  it('정산 창을 닫은 뒤에 노년기 선택 창을 연다', async () => {
    const { store, controller, sent } = setup();
    const evening = makePet({ day: 110, stage: 'senior', slot: 'afternoon' });
    const nextDay = makePet({
      day: 111,
      stage: 'senior',
      settlementPending: true,
      seniorPromptPending: true,
    });
    await controller.receive({ type: 'state', pet: evening });
    await controller.receive(settlementOf(evening, nextDay));
    await controller.receive({ type: 'seniorPrompt' });
    expect(selectSeniorPromptOpen(store.getState())).toBe(false);
    controller.closeSettlement();
    expect(selectSeniorPromptOpen(store.getState())).toBe(true);

    controller.chooseSenior('continue');
    controller.chooseSenior('continue');
    expect(sent.filter((m) => m.type === 'seniorChoice')).toHaveLength(1);
    expect(store.getState().seniorSending).toBe(true);
    await controller.receive({
      type: 'state',
      pet: { ...nextDay, settlementPending: false, seniorPromptPending: false },
    });
    expect(selectSeniorPromptOpen(store.getState())).toBe(false);
    expect(store.getState().seniorSending).toBe(false);
  });

  it('떠남 엔딩은 정산 창을 닫은 뒤에 보여준다', async () => {
    const { store, controller } = setup();
    const evening = makePet({ day: 9, slot: 'afternoon', mood: 'broken' });
    const left = makePet({ day: 10, mood: 'broken', status: 'left', settlementPending: true });
    await controller.receive({ type: 'state', pet: evening });
    await controller.receive(settlementOf(evening, left));
    await controller.receive({
      type: 'ending',
      kind: 'left',
      summary: { days: 9, friendship: 10, topAction: 'feed' },
    });
    expect(selectEndingVisible(store.getState())).toBe(false);
    controller.closeSettlement();
    expect(selectEndingVisible(store.getState())).toBe(true);
  });

  it('보내기에 실패하면 노년기 창에 오류를 남긴다', async () => {
    const { store, controller } = setup({ sendOk: false });
    controller.chooseSenior('release');
    expect(store.getState().seniorSending).toBe(false);
    expect(store.getState().lastError).toContain('연결');
  });
});
