import {
  BALANCE,
  ERROR_MESSAGES,
  applyAction,
  applyEventEffect,
  settleDay,
  type AckSettlementMessage,
  type ActMessage,
  type ActionResultMessage,
  type DaySettlement,
  type DebugMessage,
  type ErrorCode,
  type ErrorMessage,
  type EventEffect,
  type GrowthEventId,
  type Pet,
  type Rng,
  type ServerMessage,
  type SettlementMessage,
  type Slot,
} from '@grooming/shared';
import { messagesAfterSettlement, messagesAfterState, type EndingStore } from './ending.js';

export interface ActionLogEntry {
  requestId: string;
  day: number;
  slot: Slot;
  action: ActMessage['action'];
  /** 행동이 일어나지 않았으면 true (거부·자동 소모). 엔딩 요약의 횟수에서 빠진다 */
  refused: boolean;
  createdAt: number;
}

export interface DailyLogEntry {
  day: number;
  before: Pet;
  after: Pet;
  events: GrowthEventId[];
}

/** 게임 루프에 필요한 저장소 기능. PetRoom에서는 db.ts의 SqlPetStore가 구현한다 */
export interface GameStore extends EndingStore {
  /** fn 안의 쓰기를 한 번에 저장한다. 중간에 오류가 나면 모두 되돌린다 */
  transaction<T>(fn: () => T): T;
  /** 처리한 requestId면 그때 보낸 메시지 배열(JSON), 처음이면 null */
  findActionResponse(requestId: string): string | null;
  insertActionLog(entry: ActionLogEntry): void;
  setActionResponse(requestId: string, response: string): void;
  saveDailyLog(entry: DailyLogEntry): void;
  loadDailyLog(day: number): DailyLogEntry | null;
}

export interface GameContext {
  rng: Rng;
  now: number;
}

export function errorMessage(code: ErrorCode, requestId?: string): ErrorMessage {
  return {
    type: 'error',
    code,
    message: ERROR_MESSAGES[code],
    ...(requestId ? { requestId } : {}),
  };
}

function toSettlementMessage(settlement: DaySettlement): SettlementMessage {
  return {
    type: 'settlement',
    day: settlement.day,
    before: settlement.before,
    after: settlement.after,
    events: settlement.events,
    moodChanged: settlement.moodChanged,
    ...(settlement.stageChanged ? { stageChanged: settlement.stageChanged } : {}),
  };
}

/** daily_log 한 줄에서 settlement 메시지를 다시 만든다 (재접속 때 정산 창 복원) */
export function settlementFromLog(entry: DailyLogEntry): SettlementMessage {
  return {
    type: 'settlement',
    day: entry.day,
    before: entry.before,
    after: entry.after,
    events: entry.events,
    moodChanged: entry.before.mood !== entry.after.mood,
    ...(entry.after.stage !== entry.before.stage ? { stageChanged: entry.after.stage } : {}),
  };
}

/**
 * `hello` 인증 뒤 보낼 메시지: state → (정산 확인 대기 중이면) 마지막 settlement → (끝났으면) ending.
 * 노년기 선택 대기는 state.pet.seniorPromptPending으로 복원하므로 seniorPrompt는 보내지 않는다.
 */
export function messagesAfterHello(store: GameStore): ServerMessage[] {
  const pet = store.loadPet();
  if (!pet) return [errorMessage('INTERNAL')];

  const messages: ServerMessage[] = [{ type: 'state', pet }];
  if (pet.settlementPending) {
    const log = store.loadDailyLog(pet.day - 1);
    if (log) messages.push(settlementFromLog(log));
  }
  messages.push(...messagesAfterState(store, pet));
  return messages;
}

/**
 * `act` 처리 (CONTRIBUTING: requestId 중복 확인 → engine → SQLite 저장 → 응답).
 * 오후 행동이면 정산까지 한 트랜잭션으로 저장하고 actionResult → settlement → seniorPrompt/ending 순서로 돌려준다.
 */
export function handleAct(
  store: GameStore,
  message: ActMessage,
  ctx: GameContext,
): ServerMessage[] {
  const { requestId, action } = message;

  const stored = store.findActionResponse(requestId);
  if (stored !== null) return JSON.parse(stored) as ServerMessage[];

  const pet = store.loadPet();
  if (!pet) return [errorMessage('INTERNAL', requestId)];

  const result = applyAction(pet, action, ctx.rng);
  if (!result.ok) return [errorMessage(result.code, requestId)];

  const actionResult: ActionResultMessage = {
    type: 'actionResult',
    requestId,
    action,
    refused: result.refused,
    ...(result.skipped ? { skipped: true } : {}),
    deltas: result.deltas,
    ...(result.penaltyEvent ? { penaltyEvent: result.penaltyEvent } : {}),
    pet: result.pet,
  };
  const settlement = result.needsSettlement ? settleDay(result.pet, ctx.rng) : null;

  return store.transaction(() => {
    store.insertActionLog({
      requestId,
      day: pet.day,
      slot: pet.slot,
      action,
      refused: result.refused,
      createdAt: ctx.now,
    });

    const messages: ServerMessage[] = [actionResult];
    if (settlement) {
      store.saveDailyLog({
        day: settlement.day,
        before: settlement.before,
        after: settlement.after,
        events: settlement.events,
      });
      store.savePet(settlement.after);
      messages.push(toSettlementMessage(settlement));
      // 엔딩 요약은 방금 기록한 행동까지 센다
      messages.push(...messagesAfterSettlement(store, settlement.before, settlement.after));
    } else {
      store.savePet(result.pet);
    }

    store.setActionResponse(requestId, JSON.stringify(messages));
    return messages;
  });
}

/**
 * `ackSettlement` 처리. 대기 중인 정산의 day와 같을 때만 대기를 푼다.
 * 대기 중이 아니거나(중복 클릭) day가 다르면(오래된 화면) 오류 없이 최신 state를 돌려준다.
 */
export function handleAckSettlement(
  store: GameStore,
  message: AckSettlementMessage,
): ServerMessage[] {
  const pet = store.loadPet();
  if (!pet) return [errorMessage('INTERNAL')];
  if (!pet.settlementPending || message.day !== pet.day - 1) return [{ type: 'state', pet }];

  const next: Pet = { ...pet, settlementPending: false };
  store.savePet(next);
  return [{ type: 'state', pet: next }];
}

/** 성장 이벤트 추첨이 언제나 빗나가는 난수 (날짜 건너뛰기 전용) */
const NO_EVENT_RNG: Rng = () => 1 - Number.EPSILON;

/** 하루 감소를 미리 더해 둔 스탯. settleDay가 감소를 빼면 원래 스탯이 된다 */
function withoutDailyDecay(pet: Pet): Pet['stats'] {
  const stats = { ...pet.stats };
  for (const key of Object.keys(stats) as Array<keyof Pet['stats']>) {
    stats[key] += BALANCE.dailyDecay[key];
  }
  return stats;
}

function debugEventEffect(id: DebugMessage['arg']): EventEffect | null {
  if (typeof id !== 'string') return null;
  const { penaltyEvents, growthEvents } = BALANCE;
  if (id in penaltyEvents) return penaltyEvents[id as keyof typeof penaltyEvents];
  if (id in growthEvents.good) return growthEvents.good[id as keyof typeof growthEvents.good];
  if (id in growthEvents.bad) return growthEvents.bad[id as keyof typeof growthEvents.bad];
  return null;
}

/**
 * `debug` 처리. 서버가 DEBUG=true일 때만 부른다. 응답은 state와 뒤따르는 seniorPrompt/ending.
 * skipDays는 하루 감소·성장 이벤트 없이 날짜만 넘긴다. 기분·멘헤라·떠남·단계·노년기 판정은 그대로 한다.
 */
export function handleDebug(store: GameStore, message: DebugMessage): ServerMessage[] {
  const before = store.loadPet();
  if (!before) return [errorMessage('INTERNAL')];

  return store.transaction(() => {
    let pet = before;
    switch (message.cmd) {
      case 'skipDays': {
        for (let i = 0; i < message.arg; i += 1) {
          if (pet.status !== 'alive' || pet.seniorPromptPending) break;
          const day = pet;
          const settlement = settleDay(
            { ...day, stats: withoutDailyDecay(day), slot: 'afternoon', settlementPending: false },
            NO_EVENT_RNG,
          );
          store.saveDailyLog({
            day: settlement.day,
            before: day,
            after: settlement.after,
            events: settlement.events,
          });
          pet = { ...settlement.after, settlementPending: false };
        }
        break;
      }
      case 'setMood': {
        const annoyedStreak =
          message.arg === 'broken'
            ? BALANCE.mood.brokenAfterAnnoyedSettlements
            : message.arg === 'annoyed'
              ? pet.annoyedStreak
              : 0;
        pet = { ...pet, mood: message.arg, annoyedStreak };
        break;
      }
      case 'forceEvent': {
        const effect = debugEventEffect(message.arg);
        if (effect) pet = applyEventEffect(pet, effect);
        break;
      }
    }
    store.savePet(pet);
    return [{ type: 'state', pet }, ...messagesAfterSettlement(store, before, pet)];
  });
}
