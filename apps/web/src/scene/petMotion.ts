import type { ActionType } from '@grooming/shared';

/** 펫 동작 이름. 행동 6종 + 거부 */
export type PetAnimKind = ActionType | 'refuse';

/** 동작 길이 (DESIGN 4.3). CSS 키프레임 길이와 같아야 한다 */
export const PET_ANIM_MS: Record<PetAnimKind, number> = {
  feed: 2000,
  snack: 1500,
  play: 2500,
  wash: 2500,
  sleep: 2000,
  alone: 2000,
  refuse: 1500,
};

/** 반응은 0.15초 늦게 시작한다 (둔한 느낌) */
export const PET_REACTION_DELAY_MS = 150;

/** 애니메이션이 끝나 게이지를 갱신해도 되는 시점까지 */
export function petAnimTotalMs(kind: PetAnimKind): number {
  return PET_ANIM_MS[kind] + PET_REACTION_DELAY_MS;
}
