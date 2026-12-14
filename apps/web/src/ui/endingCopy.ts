import type { ActionType, EndingSummary } from '@grooming/shared';
import { withJosa } from './korean.js';

export const ACTION_LABELS: Record<ActionType, string> = {
  feed: '밥주기',
  snack: '간식주기',
  play: '놀아주기',
  wash: '씻기기',
  sleep: '재우기',
  alone: '혼자두기',
};

/** 편지에서 쓰는 "~해 준 날들" 표현 */
const ACTION_MEMORIES: Record<ActionType, string> = {
  feed: '밥을 챙겨 준 날들',
  snack: '간식을 건네준 날들',
  play: '같이 놀아 준 날들',
  wash: '씻겨 준 날들',
  sleep: '재워 준 날들',
  alone: '혼자 쉬게 해 준 날들',
};

export interface Letter {
  greeting: string;
  paragraphs: string[];
  signature: string;
}

/** 떠남 엔딩 편지. 펫이 주인에게 남기는 말 */
export function buildLeaveLetter(name: string, summary: EndingSummary): Letter {
  const together =
    summary.days > 0
      ? `우리가 함께한 ${summary.days}일 동안 고마웠어.`
      : '짧았지만 함께해서 고마웠어.';
  const memory = summary.topAction
    ? `네가 ${ACTION_MEMORIES[summary.topAction]}은 잊지 않을게.`
    : '처음 만난 날은 잊지 않을게.';

  return {
    greeting: '나의 주인에게',
    paragraphs: [
      together,
      '요즘은 마음이 너무 지쳐서, 혼자 조금 쉬어 보려고 울타리 너머로 가.',
      memory,
      '다음 친구에게는 조금 더 자주 눈을 맞춰 줘.',
    ],
    signature: `— ${name}`,
  };
}

export function endingTitle(kind: 'left' | 'released', name: string): string {
  return kind === 'left'
    ? `${withJosa(name, '이', '가')} 떠났어요`
    : `${withJosa(name, '을', '를')} 들판으로 보내 주었어요`;
}
