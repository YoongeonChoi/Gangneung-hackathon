/**
 * 캐릭터 모양 (메인페이지 petSVG의 치비 비율). 메인 장면(PetFigure.tsx, SVG)과
 * 엔딩·추억 카드(ending/draw.ts, Canvas2D)가 같은 모양을 그리도록 한 곳에 둔다.
 * 좌표는 viewBox 400×420 기준: 머리 y10~210, 몸통 y200~300, 다리 y280~380 (머리 1 : 몸통 0.45 : 다리 0.4).
 */

export const PET_VIEWBOX = { width: 400, height: 420 } as const;

/** 발밑 중앙. Canvas2D는 여기를 원점으로 옮겨 그린다 */
export const PET_FOOT = { x: 200, y: 380 } as const;

export const PET_SHADOW = { cx: 200, cy: 386, rx: 115, ry: 14 } as const;

/** 머리 = 얼굴 사진 자리 (원) */
export const PET_HEAD = { cx: 200, cy: 110, r: 100 } as const;

export interface RoundRect {
  x: number;
  y: number;
  width: number;
  height: number;
  r: number;
}

export const PET_BODY: RoundRect = { x: 152, y: 200, width: 96, height: 100, r: 34 };

export const PET_LEGS: readonly RoundRect[] = [
  { x: 158, y: 280, width: 40, height: 100, r: 20 },
  { x: 202, y: 280, width: 40, height: 100, r: 20 },
];

/** 외곽선 두께 (DESIGN --outline, 1080 기준) */
export const PET_OUTLINE = 4;

/** 캡슐형 팔: transform 없이 경로로 그려 CSS 원점 영향을 받지 않는다 */
export function limbPath(x1: number, y1: number, x2: number, y2: number, r: number): string {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const length = Math.hypot(dx, dy);
  const nx = (-dy / length) * r;
  const ny = (dx / length) * r;
  const q = (n: number): string => n.toFixed(1);
  return (
    `M${q(x1 + nx)} ${q(y1 + ny)}A${r} ${r} 0 0 1 ${q(x1 - nx)} ${q(y1 - ny)}` +
    `L${q(x2 - nx)} ${q(y2 - ny)}A${r} ${r} 0 0 1 ${q(x2 + nx)} ${q(y2 + ny)}Z`
  );
}

const ARM_RADIUS = 13;

/** 팔 두 개: 어깨 → 손 */
export const PET_ARM_ENDS = [
  { from: [160, 230], to: [142, 284] },
  { from: [240, 230], to: [258, 284] },
] as const;

export const PET_ARMS: readonly string[] = PET_ARM_ENDS.map(({ from, to }) =>
  limbPath(from[0], from[1], to[0], to[1], ARM_RADIUS),
);

/** 사진이 없을 때 기본 얼굴 */
export const PET_FACE = {
  eyes: [
    { cx: 158, cy: 118, rx: 13, ry: 17 },
    { cx: 242, cy: 118, rx: 13, ry: 17 },
  ],
  glints: [
    { cx: 153, cy: 111, r: 5 },
    { cx: 237, cy: 111, r: 5 },
  ],
  cheeks: [
    { cx: 128, cy: 150, rx: 16, ry: 9 },
    { cx: 272, cy: 150, rx: 16, ry: 9 },
  ],
  cheekAlpha: 0.55,
  smile: 'M186 152Q200 166 214 152',
  /** 멘헤라일 때 입 (아래로 휜 선) */
  frown: 'M186 160Q200 148 214 160',
} as const;

export const PET_SHADOW_ALPHA = 0.25;
