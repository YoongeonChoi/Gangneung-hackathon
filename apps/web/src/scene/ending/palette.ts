/** 장면 색은 CSS 디자인 토큰에서 읽는다 (DESIGN.md 2장: 하드코딩 hex 금지) */
const TOKENS = {
  ink: '--color-ink',
  petOutline: '--pet-outline',
  petFace: '--pet-face',
  petCheek: '--pet-cheek',
  petGlint: '--pet-glint',
  inkSoft: '--color-ink-soft',
  surface: '--color-surface',
  wall: '--scene-wall',
  floor: '--scene-floor',
  fence: '--scene-fence',
  cushion: '--scene-cushion',
  sky: '--scene-sky',
  skyLow: '--scene-sky-low',
  grass: '--scene-grass',
  grassDark: '--scene-grass-dark',
  goldLight: '--tint-gold-light',
  goldDark: '--tint-gold-dark',
  blush: '--stat-happiness',
} as const;

/** 무지개(legendary) 그라데이션: 스탯 색을 무지개 순서로. 메인 장면(PetFigure)도 같이 쓴다 */
export const RAINBOW_TOKENS = [
  '--stat-happiness',
  '--stat-hunger',
  '--tint-gold-light',
  '--stat-stamina',
  '--stat-cleanliness',
  '--stat-friendship',
] as const;

export type ScenePalette = Record<keyof typeof TOKENS, string> & { rainbow: string[] };

export function readScenePalette(root: Element = document.documentElement): ScenePalette {
  const style = getComputedStyle(root);
  const read = (name: string): string => style.getPropertyValue(name).trim();
  const entries = Object.entries(TOKENS).map(([key, token]) => [key, read(token)]);
  return {
    ...(Object.fromEntries(entries) as Record<keyof typeof TOKENS, string>),
    rainbow: RAINBOW_TOKENS.map(read),
  };
}
