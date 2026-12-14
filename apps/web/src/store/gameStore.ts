import { createStore, type StoreApi } from 'zustand/vanilla';
import {
  ERROR_MESSAGES,
  isConnectionEndingError,
  type ActionType,
  type ClientMessage,
  type ConnectionEndingErrorCode,
  type EndingMessage,
  type Pet,
  type SeniorChoice,
  type ServerMessage,
  type SettlementMessage,
} from '@grooming/shared';
import { petAnimTotalMs, type PetAnimKind } from '../scene/petMotion.js';
import { actionBlockReason, actionToastText, isGoodEvent } from '../ui/gameText.js';

/** 화면에 보이는 연결 상태 */
export type Connection = 'connecting' | 'connected' | 'reconnecting' | 'closed';

export interface Toast {
  text: string;
  id: number;
}

export interface PetAnim {
  kind: PetAnimKind;
  id: number;
}

export interface GameState {
  connection: Connection;
  /** 서버가 보낸 마지막 펫 (서버 진실, CONTRIBUTING 4장) */
  pet: Pet | null;
  /** 화면에 보이는 펫. 동작 애니메이션이 끝난 뒤, 정산 창을 닫은 뒤에 pet을 따라간다 */
  shown: Pet | null;
  /** 행동 응답·애니메이션·정산 확인 응답을 기다리는 중 */
  busy: boolean;
  anim: PetAnim | null;
  toast: Toast | null;
  /** 열려 있는 정산 창 */
  settlement: SettlementMessage | null;
  /** 받은 엔딩. 정산 창을 닫은 뒤 보여준다 */
  ending: EndingMessage | null;
  /** 노년기 선택 응답을 기다리는 중 */
  seniorSending: boolean;
  /** 마지막 오류 문구 (노년기 창 안에 보여준다) */
  lastError: string | null;
  /** 서버가 연결을 끝낸 이유. 있으면 "새로 키우기" 창을 띄운다 (직접 닫은 경우는 null) */
  blockedBy: ConnectionEndingErrorCode | null;
}

export type GameStore = StoreApi<GameState>;

export function createGameStore(): GameStore {
  return createStore<GameState>(() => ({
    connection: 'connecting',
    pet: null,
    shown: null,
    busy: false,
    anim: null,
    toast: null,
    settlement: null,
    ending: null,
    seniorSending: false,
    lastError: null,
    blockedBy: null,
  }));
}

// ── 화면용 파생값 (selector) ──

/** 노년기 선택 창: 선택 대기 중이고 정산 창·엔딩이 없을 때 */
export function selectSeniorPromptOpen(state: GameState): boolean {
  const pet = state.shown;
  return Boolean(
    pet?.seniorPromptPending && pet.status === 'alive' && !state.settlement && !state.ending,
  );
}

/** 엔딩 화면: 엔딩을 받았고 정산 창을 닫았을 때 */
export function selectEndingVisible(state: GameState): boolean {
  return state.ending !== null && state.settlement === null;
}

/** 행동 버튼을 누를 수 없는 이유. 공통 잠금(연결·대기·정산)은 사유 없이 true만 */
export function selectActionsLocked(state: GameState): boolean {
  return (
    state.connection !== 'connected' ||
    state.busy ||
    !state.shown ||
    state.shown.settlementPending ||
    state.shown.seniorPromptPending ||
    state.settlement !== null
  );
}

export interface GameControllerDeps {
  send: (message: ClientMessage) => boolean;
  /** 애니메이션 시간만큼 기다린다 (테스트에서는 바로 끝낸다) */
  wait: (ms: number) => Promise<void>;
  sound: {
    playAction: (action: ActionType, mood: Pet['mood'], refused: boolean) => void;
    playSettle: () => void;
    playEvent: (good: boolean) => void;
  };
  newRequestId: () => string;
  /** state를 처음 받았을 때 (울음소리 준비) */
  onPetLoaded?: (pet: Pet) => void;
}

export interface GameController {
  /** 서버 메시지를 받은 순서대로 처리한다. 처리가 끝나면 풀리는 Promise */
  receive: (message: ServerMessage) => Promise<void>;
  setConnection: (status: Connection) => void;
  act: (action: ActionType) => boolean;
  closeSettlement: () => void;
  chooseSenior: (choice: SeniorChoice) => void;
}

const DISCONNECTED_TEXT = '연결이 끊겼어요. 다시 연결하는 중이에요';

/** 서버 메시지 → 스토어 반영. 동작 애니메이션이 끝난 뒤에 게이지를 바꾼다 (DESIGN 4.3) */
export function createGameController(store: GameStore, deps: GameControllerDeps): GameController {
  let queue: Promise<void> = Promise.resolve();
  let nextId = 1;
  let loaded = false;

  const showToast = (text: string): void => {
    store.setState({ toast: { text, id: nextId++ } });
  };

  async function handle(message: ServerMessage): Promise<void> {
    const state = store.getState();
    switch (message.type) {
      case 'state': {
        const pet = message.pet;
        // 정산 창이 열려 있으면 그 날 저녁 모습을 유지한다
        const keepShown =
          pet.settlementPending &&
          state.settlement !== null &&
          state.settlement.after.day === pet.day;
        const settlementClosed = !pet.settlementPending ? { settlement: null } : {};
        store.setState({
          pet,
          shown: keepShown ? state.shown : pet,
          busy: false,
          seniorSending: false,
          lastError: null,
          ...settlementClosed,
        });
        if (!loaded) {
          loaded = true;
          deps.onPetLoaded?.(pet);
        }
        return;
      }
      case 'actionResult': {
        // 오후 행동이면 정산이 뒤따르므로 잠금을 풀지 않는다
        const settlementFollows = state.pet?.slot === 'afternoon';
        const kind: PetAnimKind = message.refused ? 'refuse' : message.action;
        store.setState({ anim: { kind, id: nextId++ } });
        deps.sound.playAction(message.action, message.pet.mood, message.refused);
        if (message.penaltyEvent) deps.sound.playEvent(false);
        await deps.wait(petAnimTotalMs(kind));
        store.setState({
          pet: message.pet,
          shown: message.pet,
          anim: null,
          busy: settlementFollows,
        });
        showToast(actionToastText(message));
        return;
      }
      case 'settlement': {
        const shownDay = state.shown?.day;
        store.setState({
          pet: message.after,
          settlement: message,
          // 새로 고침 뒤라 저녁 모습이 없으면 정산 전 모습을 보여준다
          shown: shownDay === message.day ? state.shown : message.before,
          busy: true,
        });
        deps.sound.playSettle();
        for (const event of message.events) deps.sound.playEvent(isGoodEvent(event));
        return;
      }
      case 'seniorPrompt':
        // 노년기 선택 창은 shown.seniorPromptPending으로 연다 (정산 창을 닫은 뒤)
        return;
      case 'ending':
        store.setState({ ending: message, busy: false, seniorSending: false });
        return;
      case 'error':
        store.setState({
          busy: false,
          seniorSending: false,
          lastError: message.message || ERROR_MESSAGES[message.code],
          ...(isConnectionEndingError(message.code)
            ? { connection: 'closed' as const, blockedBy: message.code }
            : {}),
        });
        showToast(message.message || ERROR_MESSAGES[message.code]);
        return;
    }
  }

  return {
    receive(message) {
      queue = queue.then(() => handle(message)).catch(() => undefined);
      return queue;
    },

    setConnection(status) {
      store.setState(
        status === 'connected' ? { connection: status } : { connection: status, busy: false },
      );
    },

    act(action) {
      const state = store.getState();
      const pet = state.shown;
      if (selectActionsLocked(state) || !pet || actionBlockReason(pet, action)) return false;
      store.setState({ busy: true, lastError: null });
      const sent = deps.send({ type: 'act', action, requestId: deps.newRequestId() });
      if (!sent) {
        store.setState({ busy: false });
        showToast(DISCONNECTED_TEXT);
      }
      return sent;
    },

    closeSettlement() {
      const { settlement, pet } = store.getState();
      if (!settlement) return;
      store.setState({ settlement: null, shown: pet, busy: true });
      if (!deps.send({ type: 'ackSettlement', day: settlement.day })) {
        store.setState({ busy: false });
        showToast(DISCONNECTED_TEXT);
      }
    },

    chooseSenior(choice) {
      if (store.getState().seniorSending) return;
      store.setState({ seniorSending: true, lastError: null });
      if (!deps.send({ type: 'seniorChoice', choice })) {
        store.setState({ seniorSending: false, lastError: DISCONNECTED_TEXT });
      }
    },
  };
}
