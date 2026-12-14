import {
  ERROR_MESSAGES,
  applySeniorChoice,
  buildEndingSummary,
  getEndingKind,
  type ActionType,
  type EndingMessage,
  type ErrorMessage,
  type Pet,
  type SeniorChoice,
  type SeniorPromptMessage,
  type StateMessage,
} from '@grooming/shared';

/** 엔딩 처리에 필요한 저장소 기능. PetRoom에서는 db.ts의 SqlPetStore가 구현한다 */
export interface EndingStore {
  loadPet(): Pet | null;
  savePet(pet: Pet): void;
  /** 거부되지 않은 행동만 센 횟수 */
  countSuccessfulActions(): Partial<Record<ActionType, number>>;
}

export type EndingServerMessage = StateMessage | SeniorPromptMessage | EndingMessage | ErrorMessage;

export function buildEndingMessage(store: EndingStore, pet: Pet): EndingMessage | null {
  const kind = getEndingKind(pet);
  if (!kind) return null;
  return {
    type: 'ending',
    kind,
    summary: buildEndingSummary(pet, store.countSuccessfulActions()),
  };
}

/**
 * WebSocket `seniorChoice` 처리. 저장을 마친 뒤 보낼 메시지를 순서대로 돌려준다.
 * 선택 대기 중이 아니면(중복 클릭, 오래된 화면) 오류 대신 최신 state를 돌려준다.
 */
export function handleSeniorChoice(
  store: EndingStore,
  choice: SeniorChoice,
): EndingServerMessage[] {
  const pet = store.loadPet();
  if (!pet) {
    return [{ type: 'error', code: 'INTERNAL', message: ERROR_MESSAGES.INTERNAL }];
  }

  const result = applySeniorChoice(pet, choice);
  if (!result.ok) {
    if (result.reason === 'notActive') {
      return [{ type: 'error', code: 'PET_NOT_ACTIVE', message: ERROR_MESSAGES.PET_NOT_ACTIVE }];
    }
    return [{ type: 'state', pet }];
  }

  store.savePet(result.pet);
  const messages: EndingServerMessage[] = [{ type: 'state', pet: result.pet }];
  const ending = buildEndingMessage(store, result.pet);
  if (ending) messages.push(ending);
  return messages;
}

/**
 * 정산을 저장하고 `settlement`를 보낸 직후 이어서 보낼 메시지.
 * 이번 정산에서 노년기 선택 대기가 켜졌으면 seniorPrompt, 떠났으면 ending.
 */
export function messagesAfterSettlement(
  store: EndingStore,
  before: Pet,
  after: Pet,
): EndingServerMessage[] {
  if (!getEndingKind(before)) {
    const ending = buildEndingMessage(store, after);
    if (ending) return [ending];
  }
  if (!before.seniorPromptPending && after.seniorPromptPending) {
    return [{ type: 'seniorPrompt' }];
  }
  return [];
}

/** `hello` 인증 뒤 `state`에 이어 보낼 메시지. 이미 끝난 펫이면 엔딩을 다시 보낸다 */
export function messagesAfterState(store: EndingStore, pet: Pet): EndingServerMessage[] {
  const ending = buildEndingMessage(store, pet);
  return ending ? [ending] : [];
}
