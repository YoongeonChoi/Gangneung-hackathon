import {
  BALANCE,
  ERROR_MESSAGES,
  type ActionResultMessage,
  type ActionRule,
  type ActionType,
  type ConnectionEndingErrorCode,
  type ErrorCode,
  type EventEffect,
  type EventId,
  type Mood,
  type Pet,
  type Stage,
  type StatDelta,
  type StatKey,
} from '@grooming/shared';

/** 메인 화면 문구. 메인페이지(루트 index.html)의 라벨과 같다 */

export const ACTION_ORDER: readonly ActionType[] = [
  'feed',
  'snack',
  'play',
  'wash',
  'sleep',
  'alone',
];

export const ACTION_LABELS: Record<ActionType, string> = {
  feed: '밥주기',
  snack: '간식주기',
  play: '놀아주기',
  wash: '씻기기',
  sleep: '재우기',
  alone: '혼자두기',
};

export const ACTION_ICONS: Record<ActionType, string> = {
  feed: '🍚',
  snack: '🍪',
  play: '⚽',
  wash: '🫧',
  sleep: '🛏️',
  alone: '🎵',
};

export const ACTION_DESCRIPTIONS: Record<ActionType, string> = {
  feed: '밥을 먹여서 배를 채워요.',
  snack: '간식으로 기분을 좋게 해요.',
  play: '함께 놀아줘요.',
  wash: '씻겨서 깨끗하게 해요. 다만 씻는 건 싫어해서 우정이 줄어요.',
  sleep: '푹 재워서 체력을 되찾아요. 오전에만 할 수 있어요.',
  alone: '혼자 쉬게 둬서 기분을 좋게 해요.',
};

export type GaugeKey = StatKey | 'stamina';

export const GAUGE_ORDER: readonly GaugeKey[] = [
  'hunger',
  'happiness',
  'cleanliness',
  'friendship',
  'stamina',
];

export const STAT_LABELS: Record<GaugeKey, string> = {
  hunger: '배부름',
  happiness: '행복',
  cleanliness: '청결',
  friendship: '우정',
  stamina: '체력',
};

export const STAGE_LABELS: Record<Stage, string> = {
  infant: '수유기',
  growing: '발달기',
  mature: '성숙기',
  senior: '노년기',
};

export const MOOD_LABELS: Record<Mood, string> = {
  happy: '행복',
  angry: '분노',
  annoyed: '짜증',
  broken: '멘헤라',
};

export const EVENT_NAMES: Record<EventId, string> = {
  spillBowl: '밥그릇 엎기',
  mudRoll: '진흙 밭에서 뒹굴기',
  chewFurniture: '가구 물어뜯기',
  cryAllNight: '밤새 울기',
  escapePen: '우리 탈출 소동',
  contestWin: '동네 뚱보 대회 우승',
  snackStash: '숨겨둔 간식 창고 발견',
  sunNap: '햇볕 낮잠',
  lapSleep: '주인 품에서 잠듦',
  cold: '감기',
  shedding: '털갈이 시즌',
  catFight: '옆집 고양이와 싸움',
  lost: '우리 탈출 후 길 잃음',
};

export const SLOT_LABELS = { morning: '☀ 오전', afternoon: '🌇 오후' } as const;

export const CONNECTION_LABELS = {
  connecting: '연결 중',
  connected: '연결됨',
  reconnecting: '다시 연결 중',
  closed: '연결 끊김',
} as const;

/** 서버가 연결을 끝냈을 때 띄우는 창 (DESIGN 3장 접속 정보 오류) */
export const CONNECTION_ENDED_TEXT: Record<
  ConnectionEndingErrorCode,
  { title: string; body: string }
> = {
  UNAUTHORIZED: {
    title: '들어갈 수 없어요',
    body: `${ERROR_MESSAGES.UNAUTHORIZED}. 이 기기에 저장된 정보로는 이어서 키울 수 없어요.`,
  },
  PET_NOT_FOUND: {
    title: ERROR_MESSAGES.PET_NOT_FOUND,
    body: '다른 기기에서 새로 시작했거나 기록이 지워졌어요. 새로 키워 주세요.',
  },
};

export const WARNING_TEXT = '화가 많이 난 것 같아요. 이대로면 위험해요.';
export const REFUSED_TEXT = '싫어! 오늘은 안 할래';
export const SKIPPED_TEXT = '우리 탈출 소동 뒤라 이번 일과는 쉬어요';
export const DONE_TEXT = '완료';

export function isGoodEvent(id: EventId): boolean {
  return id in BALANCE.growthEvents.good;
}

export function gaugeValue(pet: Pet, key: GaugeKey): number {
  return key === 'stamina' ? pet.stamina : pet.stats[key];
}

export function signed(value: number): string {
  return `${value > 0 ? '+' : ''}${value}`;
}

/** 툴팁의 효과 설명 조각("배부름 +30" 하나씩). 수치는 BALANCE에서 읽는다 */
export function actionEffectParts(action: ActionType): string[] {
  const rule: ActionRule = BALANCE.actions[action];
  const parts: string[] = [];
  for (const [key, value] of Object.entries(rule.delta) as Array<[StatKey, number]>) {
    parts.push(`${STAT_LABELS[key]} ${signed(value)}`);
  }
  if (rule.setCleanliness !== undefined)
    parts.push(`${STAT_LABELS.cleanliness} ${rule.setCleanliness}`);
  if (rule.happinessRandom) {
    const [min, max] = rule.happinessRandom;
    parts.push(`${STAT_LABELS.happiness} +${min}~${max}`);
  }
  parts.push(
    rule.stamina === 0 ? '체력 소모 없음' : `${STAT_LABELS.stamina} ${signed(rule.stamina)}`,
  );
  return parts;
}

export function actionEffectText(action: ActionType): string {
  return actionEffectParts(action).join(' · ');
}

const EVENT_EFFECTS: Record<EventId, EventEffect> = {
  ...BALANCE.penaltyEvents,
  ...BALANCE.growthEvents.good,
  ...BALANCE.growthEvents.bad,
};

/** 정산 이벤트 카드의 효과 설명. 수치는 BALANCE에서 읽고, 스탯은 게이지 순서로 쓴다 */
export function eventEffectText(id: EventId): string {
  const effect = EVENT_EFFECTS[id];
  const parts = GAUGE_ORDER.flatMap((key) => {
    const value = effect[key];
    return value ? [`${STAT_LABELS[key]} ${signed(value)}`] : [];
  });
  if (effect.skipNextSlot) parts.push('다음 일과 쉼');
  return parts.join(' · ');
}

/** 버튼마다 따로 막히는 이유 */
export type ActionBlockCode = Extract<
  ErrorCode,
  'PET_NOT_ACTIVE' | 'WRONG_SLOT' | 'NOT_ENOUGH_STAMINA'
>;

/** 버튼 아래 작은 글씨 (DESIGN 3.1) */
export const ACTION_BLOCK_SHORT: Record<ActionBlockCode, string> = {
  PET_NOT_ACTIVE: '끝났어요',
  WRONG_SLOT: '오전에만',
  NOT_ENOUGH_STAMINA: '체력 부족',
};

/**
 * 버튼을 누를 수 없는 이유 (화면 안내용). 판정은 서버가 다시 한다.
 * 메인페이지와 같은 순서: 끝난 펫 → 시간 → 체력.
 */
export function actionBlockCode(pet: Pet, action: ActionType): ActionBlockCode | null {
  const rule: ActionRule = BALANCE.actions[action];
  if (pet.status !== 'alive') return 'PET_NOT_ACTIVE';
  if (!rule.slots.includes(pet.slot)) return 'WRONG_SLOT';
  if (pet.stamina < Math.max(0, -rule.stamina)) return 'NOT_ENOUGH_STAMINA';
  return null;
}

export function actionBlockReason(pet: Pet, action: ActionType): string | null {
  const code = actionBlockCode(pet, action);
  return code ? ERROR_MESSAGES[code] : null;
}

/** 버튼 아래 체력 비용: "체력 -5", "체력 +60", "체력 0" */
export function actionCostText(action: ActionType): string {
  return `${STAT_LABELS.stamina} ${signed(BALANCE.actions[action].stamina)}`;
}

/** 정산에서 짜증이 한 번만 더 이어지면 멘헤라가 될 때 경고한다 */
export function shouldWarn(pet: Pet): boolean {
  return (
    pet.mood !== 'broken' && pet.annoyedStreak === BALANCE.mood.brokenAfterAnnoyedSettlements - 1
  );
}

export function deltaText(deltas: StatDelta): string {
  return GAUGE_ORDER.flatMap((key) => {
    const value = deltas[key];
    return value ? [`${STAT_LABELS[key]} ${signed(value)}`] : [];
  }).join('  ');
}

/** 행동 결과 토스트 문구 (메인페이지와 같음) */
export function actionToastText(result: ActionResultMessage): string {
  if (result.skipped) return SKIPPED_TEXT;
  if (result.refused) return REFUSED_TEXT;
  if (result.penaltyEvent) return `앗, ${EVENT_NAMES[result.penaltyEvent]}`;
  return deltaText(result.deltas) || DONE_TEXT;
}
