import type { PetCredentials } from '@grooming/shared';
import { setPetVoice, sound } from '../audio/sound.js';
import { GameSocket, type SocketStatus } from '../net/gameSocket.js';
import { getPetFaceUrl, getPetSocketUrl } from '../net/petApi.js';
import {
  createGameController,
  createGameStore,
  type Connection,
  type GameController,
  type GameStore,
} from './gameStore.js';

/** 소켓 상태 → 화면 연결 상태. state를 받아야 연결됨이다 */
export const CONNECTION_OF: Record<SocketStatus, Connection> = {
  connecting: 'connecting',
  open: 'connected',
  reconnecting: 'reconnecting',
  closed: 'closed',
};

/** 펫 하나를 키우는 동안의 연결 묶음: 스토어 + 서버 메시지 처리 + WebSocket */
export interface GameSession {
  petId: string;
  store: GameStore;
  controller: GameController;
  faceUrl: string;
  start: () => void;
  stop: () => void;
}

export function createGameSession(credentials: PetCredentials): GameSession {
  const store = createGameStore();
  let socket: GameSocket | null = null;

  const controller = createGameController(store, {
    send: (message) => socket?.send(message) ?? false,
    wait: (ms) => new Promise((resolve) => window.setTimeout(resolve, ms)),
    sound,
    newRequestId: () => crypto.randomUUID(),
    onPetLoaded: (pet) => setPetVoice(pet),
  });

  socket = new GameSocket({
    url: getPetSocketUrl(credentials.petId),
    token: credentials.token,
    onMessage: (message) => void controller.receive(message),
    onStatus: (status) => controller.setConnection(CONNECTION_OF[status]),
  });

  return {
    petId: credentials.petId,
    store,
    controller,
    faceUrl: getPetFaceUrl(credentials.petId),
    start: () => socket?.start(),
    stop: () => socket?.close(),
  };
}
