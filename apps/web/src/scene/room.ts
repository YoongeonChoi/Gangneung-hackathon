/**
 * 방 구석(ㄱ자 벽) + ㅁ자 우리, 등각 투영. 메인페이지(루트 index.html)의 장면을 옮겼다.
 * 좌표는 1080×1080 장면 기준(장면 SVG viewBox와 같다).
 */

export type Point = readonly [number, number];

export const SCENE_SIZE = 1080;

/** 우리 네 꼭짓점과 울타리 높이 */
export const PEN = {
  back: [540, 490],
  right: [1040, 740],
  left: [40, 740],
  front: [540, 990],
  height: 80,
} as const satisfies Record<string, Point | number>;

export const FLOOR_PATH = 'M0 690L540 420L1080 690L1080 1080L0 1080Z';

const PEN_HALF_WIDTH = 500;
const PEN_HALF_DEPTH = 250;

/** 우리 바닥 좌표(u, v: 0~1) → 장면 좌표 */
export function toScreen(u: number, v: number): Point {
  return [PEN.back[0] + (u - v) * PEN_HALF_WIDTH, PEN.back[1] + (u + v) * PEN_HALF_DEPTH];
}

export const PEN_DIAMOND = `M${PEN.back.join(' ')}L${PEN.right.join(' ')}L${PEN.front.join(' ')}L${PEN.left.join(' ')}Z`;

const FENCE_POSTS = 6;
const RAIL_LOW = 0.3;
const RAIL_HIGH = 0.8;

/** a → b 울타리: 가로대 두 줄 + 기둥 */
export function fencePath(a: Point, b: Point): string {
  const h = PEN.height;
  let d = `M${a[0]} ${a[1] - h * RAIL_LOW}L${b[0]} ${b[1] - h * RAIL_LOW}`;
  d += `M${a[0]} ${a[1] - h * RAIL_HIGH}L${b[0]} ${b[1] - h * RAIL_HIGH}`;
  for (let i = 0; i <= FENCE_POSTS; i += 1) {
    const x = a[0] + ((b[0] - a[0]) * i) / FENCE_POSTS;
    const y = a[1] + ((b[1] - a[1]) * i) / FENCE_POSTS;
    d += `M${x} ${y}L${x} ${y - h}`;
  }
  return d;
}

const GRID_LINES = 9;
const GRID_STEP = 120;

/** 바닥 마름모 격자 (바닥 모양으로 잘라 쓴다) */
export function floorGridPath(): string {
  let d = '';
  for (let k = 0; k < GRID_LINES; k += 1) {
    const c = GRID_STEP * k;
    d += `M0 ${150 + c}L1080 ${690 + c}M0 ${690 + c}L1080 ${150 + c}`;
  }
  return d;
}

// ── DVD 화면 보호기처럼 우리 안을 튕기며 돌아다니기 ──

/** 우리 가장자리 여백 (u, v 범위) */
export const WALK_MIN = 0.14;
export const WALK_MAX = 0.86;
/** 1초에 움직이는 u·v 양 (범위) */
const SPEED_MIN = 0.22;
const SPEED_MAX = 0.38;
/** 멘헤라·동작 줄이기일 때 속도 배율 */
export const BROKEN_SPEED = 0.35;
export const REDUCED_SPEED = 0.5;
/** 한 프레임 최대 시간(초). 탭을 오래 비웠다 돌아와도 순간이동하지 않게 */
export const MAX_FRAME_SEC = 0.05;
/** 앞쪽(u+v가 클수록)일수록 크게: 너비 % = BASE + GROW × (u+v)/2 */
export const PET_WIDTH_BASE = 28;
export const PET_WIDTH_GROW = 9;

export interface Walker {
  u: number;
  v: number;
  du: number;
  dv: number;
  /** 걸은 시간(초). 몸 흔들림 위상 */
  t: number;
}

function randomSpeed(random: () => number): number {
  return SPEED_MIN + random() * (SPEED_MAX - SPEED_MIN);
}

function randomSign(random: () => number): number {
  return random() < 0.5 ? -1 : 1;
}

export function createWalker(random: () => number = Math.random): Walker {
  return {
    u: 0.5,
    v: 0.5,
    du: randomSpeed(random) * randomSign(random),
    dv: randomSpeed(random) * randomSign(random),
    t: 0,
  };
}

/** 가장자리에 닿으면 그 축은 반대로, 다른 축은 속도만 새로 뽑는다 */
function bounce(w: Walker, axis: 'u' | 'v', random: () => number): void {
  if (w[axis] >= WALK_MIN && w[axis] <= WALK_MAX) return;
  const speed = axis === 'u' ? 'du' : 'dv';
  const otherSpeed = axis === 'u' ? 'dv' : 'du';
  w[axis] = Math.max(WALK_MIN, Math.min(WALK_MAX, w[axis]));
  w[speed] = -Math.sign(w[speed]) * randomSpeed(random);
  w[otherSpeed] = Math.sign(w[otherSpeed]) * randomSpeed(random);
}

/** dt초만큼 걷는다 (speed는 배율) */
export function stepWalker(
  w: Walker,
  dt: number,
  speed: number,
  random: () => number = Math.random,
): void {
  w.u += w.du * speed * dt;
  w.v += w.dv * speed * dt;
  bounce(w, 'u', random);
  bounce(w, 'v', random);
  w.t += dt;
}

export function petWidthPercent(w: Walker): number {
  return PET_WIDTH_BASE + (PET_WIDTH_GROW * (w.u + w.v)) / 2;
}

/** 걸을 때 몸 흔들림: sin(t × 주파수) × 각도 */
const SWAY_FREQUENCY = 7;
const SWAY_DEG = 2.5;
/** 기분 표시(💢 등)는 머리 위: 발끝에서 몸 너비 × 0.93 + 9% 위 */
const FX_HEAD_RATIO = 0.93;
const FX_GAP_PERCENT = 9;

/** 장면 안 위치 (모두 장면 크기에 대한 %) */
export interface PetPlacement {
  left: number;
  top: number;
  width: number;
  rotateDeg: number;
  fxTop: number;
}

/** 걷는 위치 → 펫·기분 표시 배치. 앞쪽일수록 크게 그린다 */
export function petPlacement(w: Walker, sway: boolean): PetPlacement {
  const [x, y] = toScreen(w.u, w.v);
  const width = petWidthPercent(w);
  const left = (x / SCENE_SIZE) * 100;
  const top = (y / SCENE_SIZE) * 100;
  return {
    left,
    top,
    width,
    rotateDeg: sway ? Math.sin(w.t * SWAY_FREQUENCY) * SWAY_DEG : 0,
    fxTop: top - width * FX_HEAD_RATIO - FX_GAP_PERCENT,
  };
}
