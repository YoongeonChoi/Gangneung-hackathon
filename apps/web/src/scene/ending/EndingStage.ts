import type { EndingKind } from '@grooming/shared';
import {
  drawEnvelope,
  drawField,
  drawPet,
  drawPetals,
  drawRoomBack,
  drawRoomFront,
  drawVignette,
  type PetLook,
} from './draw.js';
import { readScenePalette } from './palette.js';
import {
  LEAVE_TOTAL_MS,
  RELEASE_TOTAL_MS,
  SCENE_SIZE,
  leaveFrame,
  releaseFrame,
  type EndingFrame,
} from './timeline.js';

/** 엔딩 장면에서는 울타리·들판이 보이도록 캐릭터를 조금 작게 그린다 */
const ENDING_PET_SCALE = 0.85;

export interface EndingStageOptions {
  canvas: HTMLCanvasElement;
  kind: EndingKind;
  look: Omit<PetLook, 'broken'>;
  /** 친구 얼굴 이미지 URL. 없거나 못 불러오면 기본 얼굴로 그린다 */
  faceUrl: string | null;
  reducedMotion: boolean;
  /** 연출이 끝났을 때 한 번 (건너뛰기 포함) */
  onFinished: () => void;
}

export interface EndingStage {
  /** 연출을 끝 장면으로 건너뛴다 */
  skip(): void;
  destroy(): void;
}

/**
 * 엔딩 장면을 canvas에 명령형으로 그린다. React는 만들고(create) 없애기(destroy)만 한다.
 * - left: 멘헤라 떨림 → 울타리 넘어 퇴장 → 빈 우리에 편지
 * - released: 들판으로 걸어가 사라짐
 */
export function createEndingStage(options: EndingStageOptions): EndingStage {
  const { canvas, kind, reducedMotion, onFinished } = options;
  const ctx = canvas.getContext('2d');
  canvas.width = SCENE_SIZE;
  canvas.height = SCENE_SIZE;

  const palette = readScenePalette();
  const look: PetLook = { ...options.look, broken: kind === 'left' };
  const frameAt = kind === 'left' ? leaveFrame : releaseFrame;
  const totalMs = kind === 'left' ? LEAVE_TOTAL_MS : RELEASE_TOTAL_MS;

  let face: HTMLImageElement | null = null;
  let startedAt: number | null = null;
  let skippedAt: number | null = null;
  let rafId = 0;
  let finished = false;
  let destroyed = false;

  if (options.faceUrl) {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => {
      if (!destroyed) face = img;
    };
    img.src = options.faceUrl;
  }

  function render(ms: number, frame: EndingFrame): void {
    if (!ctx) return;
    const pose = { ...frame.pose, scale: frame.pose.scale * ENDING_PET_SCALE };
    ctx.clearRect(0, 0, SCENE_SIZE, SCENE_SIZE);
    if (kind === 'left') {
      drawRoomBack(ctx, palette);
      if (frame.visible) drawPet(ctx, pose, frame.shakeX, look, face, palette);
      if (frame.done) drawEnvelope(ctx, palette);
      drawRoomFront(ctx, palette);
      drawVignette(ctx, palette);
    } else {
      drawField(ctx, palette);
      if (frame.visible) drawPet(ctx, pose, 0, look, face, palette);
      if (!reducedMotion) drawPetals(ctx, ms, palette);
    }
  }

  function tick(now: number): void {
    if (destroyed) return;
    startedAt ??= now;
    const ms = skippedAt ?? now - startedAt;
    const frame = frameAt(ms, reducedMotion);
    render(now - startedAt, frame);

    if (frame.done && !finished) {
      finished = true;
      onFinished();
    }
    // 방생은 꽃잎이 계속 날리므로 끝난 뒤에도 그린다. 떠남은 정지 화면.
    const keepAnimating = !frame.done || (kind === 'released' && !reducedMotion);
    if (keepAnimating) rafId = requestAnimationFrame(tick);
  }

  rafId = requestAnimationFrame(tick);

  return {
    skip() {
      if (destroyed || finished) return;
      skippedAt = totalMs;
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(tick);
    },
    destroy() {
      destroyed = true;
      cancelAnimationFrame(rafId);
    },
  };
}
