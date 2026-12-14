const HANGUL_START = 0xac00;
const HANGUL_END = 0xd7a3;
const JONGSEONG_COUNT = 28;

/**
 * 이름 뒤 조사를 받침에 맞춰 붙인다. 한글이 아니면 두 형태를 함께 쓴다.
 * withJosa('초코', '이', '가') → '초코가', withJosa('멍멍', '을', '를') → '멍멍을'
 */
export function withJosa(word: string, withBatchim: string, withoutBatchim: string): string {
  const last = word.trim().slice(-1);
  const code = last.charCodeAt(0);
  if (Number.isNaN(code) || code < HANGUL_START || code > HANGUL_END) {
    return `${word}${withBatchim}(${withoutBatchim})`;
  }
  const hasBatchim = (code - HANGUL_START) % JONGSEONG_COUNT !== 0;
  return `${word}${hasBatchim ? withBatchim : withoutBatchim}`;
}
