/**
 * 엔딩 연출 타임라인 (DESIGN.md 4.3, 엔딩 연출표).
 * 경과 시간(ms) → 캐릭터 포즈를 계산하는 순수 함수. 좌표는 장면 1080×1080 기준, (x, y)는 발밑 중앙.
 */

export const SCENE_SIZE = 1080;
export const FLOOR_Y = 820;

/** 우리 오른쪽 울타리 x (떠날 때 넘는 곳) */
export const CAGE_RIGHT_X = 800;

/** 멘헤라 단계마다 3%씩 작아지므로 떠날 때는 3단계만큼 축소 (DESIGN broken-idle) */
const BROKEN_SHRINK_PER_STEP = 0.03;
const BROKEN_STEPS_AT_LEAVE = 3;
export const BROKEN_SCALE = 1 - BROKEN_SHRINK_PER_STEP * BROKEN_STEPS_AT_LEAVE;

const SHIVER_AMPLITUDE_PX = 2;
const SHIVER_PERIOD_MS = 90;
const STEP_PERIOD_MS = 500;
const STEP_BOB_PX = 14;
const HOP_HEIGHT_PX = 200;
const HOP_TILT_RAD = 0.18;

export interface Pose {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  alpha: number;
}

export interface EndingFrame {
  pose: Pose;
  /** 멘헤라 떨림 (px). reduced motion이면 0 */
  shakeX: number;
  visible: boolean;
  done: boolean;
}

/** GSAP power1.inOut과 같은 곡선 */
export function power1InOut(t: number): number {
  const p = clamp01(t);
  return p < 0.5 ? 2 * p * p : 1 - (-2 * p + 2) ** 2 / 2;
}

function clamp01(t: number): number {
  return Math.min(1, Math.max(0, t));
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** 0~1 구간 진행률 */
function progress(ms: number, start: number, end: number): number {
  return clamp01((ms - start) / (end - start));
}

/** 둔한 걸음: 발을 디딜 때마다 위로 살짝 튄다 */
function stepBob(ms: number, reducedMotion: boolean): number {
  if (reducedMotion) return 0;
  return -Math.abs(Math.sin((ms / STEP_PERIOD_MS) * Math.PI)) * STEP_BOB_PX;
}

// ── 떠남: 망가진 모습으로 떨기 → 울타리까지 걸어감 → 넘음 → 화면 오른쪽 밖으로 (4초) ──

export const LEAVE_PHASES = {
  shiverEnd: 1500,
  walkEnd: 3000,
  hopEnd: 3800,
  awayEnd: 5500,
} as const;
export const LEAVE_TOTAL_MS = LEAVE_PHASES.awayEnd;

const LEAVE_START_X = SCENE_SIZE / 2;
const HOP_START_X = CAGE_RIGHT_X - 90;
const HOP_END_X = CAGE_RIGHT_X + 110;
const OFFSCREEN_X = SCENE_SIZE + 260;

export function leaveFrame(ms: number, reducedMotion = false): EndingFrame {
  const { shiverEnd, walkEnd, hopEnd, awayEnd } = LEAVE_PHASES;
  const base: Pose = { x: LEAVE_START_X, y: FLOOR_Y, scale: BROKEN_SCALE, rotation: 0, alpha: 1 };
  const shakeX = reducedMotion
    ? 0
    : Math.sin((ms / SHIVER_PERIOD_MS) * Math.PI * 2) * SHIVER_AMPLITUDE_PX;

  if (ms < shiverEnd) {
    return { pose: base, shakeX, visible: true, done: false };
  }
  if (ms < walkEnd) {
    const t = power1InOut(progress(ms, shiverEnd, walkEnd));
    return {
      pose: {
        ...base,
        x: lerp(LEAVE_START_X, HOP_START_X, t),
        y: FLOOR_Y + stepBob(ms, reducedMotion),
      },
      shakeX: 0,
      visible: true,
      done: false,
    };
  }
  if (ms < hopEnd) {
    const t = progress(ms, walkEnd, hopEnd);
    return {
      pose: {
        ...base,
        x: lerp(HOP_START_X, HOP_END_X, power1InOut(t)),
        y: FLOOR_Y - Math.sin(t * Math.PI) * HOP_HEIGHT_PX,
        rotation: Math.sin(t * Math.PI) * HOP_TILT_RAD,
      },
      shakeX: 0,
      visible: true,
      done: false,
    };
  }
  if (ms < awayEnd) {
    const t = power1InOut(progress(ms, hopEnd, awayEnd));
    return {
      pose: {
        ...base,
        x: lerp(HOP_END_X, OFFSCREEN_X, t),
        y: FLOOR_Y + stepBob(ms, reducedMotion),
      },
      shakeX: 0,
      visible: true,
      done: false,
    };
  }
  return { pose: { ...base, x: OFFSCREEN_X }, shakeX: 0, visible: false, done: true };
}

// ── 방생: 뒤돌아 갸웃 → 들판 너머로 천천히 걸어가며 작아짐 ──

export const RELEASE_PHASES = {
  lookBackEnd: 1200,
  walkEnd: 5200,
} as const;
export const RELEASE_TOTAL_MS = RELEASE_PHASES.walkEnd;

const RELEASE_START = { x: SCENE_SIZE / 2, y: 940 };
const RELEASE_HORIZON = { x: 700, y: 610 };
const RELEASE_END_SCALE = 0.28;
const LOOK_BACK_TILT_RAD = 0.1;
const FADE_FROM = 0.8;

export function releaseFrame(ms: number, reducedMotion = false): EndingFrame {
  const { lookBackEnd, walkEnd } = RELEASE_PHASES;
  const start: Pose = { ...RELEASE_START, scale: 1, rotation: 0, alpha: 1 };

  if (ms < lookBackEnd) {
    const t = progress(ms, 0, lookBackEnd);
    const tilt = reducedMotion ? 0 : Math.sin(t * Math.PI) * LOOK_BACK_TILT_RAD;
    return { pose: { ...start, rotation: tilt }, shakeX: 0, visible: true, done: false };
  }
  if (ms < walkEnd) {
    const raw = progress(ms, lookBackEnd, walkEnd);
    const t = power1InOut(raw);
    const bobScale = 1 - t;
    return {
      pose: {
        x: lerp(RELEASE_START.x, RELEASE_HORIZON.x, t),
        y: lerp(RELEASE_START.y, RELEASE_HORIZON.y, t) + stepBob(ms, reducedMotion) * bobScale,
        scale: lerp(1, RELEASE_END_SCALE, t),
        rotation: 0,
        alpha: raw < FADE_FROM ? 1 : 1 - (raw - FADE_FROM) / (1 - FADE_FROM),
      },
      shakeX: 0,
      visible: true,
      done: false,
    };
  }
  return {
    pose: { ...RELEASE_HORIZON, scale: RELEASE_END_SCALE, rotation: 0, alpha: 0 },
    shakeX: 0,
    visible: false,
    done: true,
  };
}
