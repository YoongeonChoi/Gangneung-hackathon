import type { Stage } from '@grooming/shared';
import headRigData from './headRig.json';

export interface FaceSlot {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotation: number;
}

export interface StageHeadRig {
  headAnchor: { x: number; y: number };
  faceSlot: FaceSlot;
}

export interface HeadRigConfig {
  canvasSize: { width: number; height: number };
  stages: Record<Stage, StageHeadRig>;
}

export const HEAD_RIG: HeadRigConfig = headRigData;

export function getFaceDrawRect(slot: FaceSlot): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  return {
    x: slot.cx - slot.rx,
    y: slot.cy - slot.ry,
    width: slot.rx * 2,
    height: slot.ry * 2,
  };
}

export interface CompositePreviewOptions {
  canvas: HTMLCanvasElement;
  faceImage: CanvasImageSource;
  stage?: Stage;
  bodyColor?: string;
}

/**
 * 머리 실루엣과 타원 마스크된 얼굴 이미지를 합성해 미리보기 캔버스에 그린다.
 */
export function renderFaceCompositePreview({
  canvas,
  faceImage,
  stage = 'infant',
  bodyColor = '#F5E6CC',
}: CompositePreviewOptions): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const { width, height } = HEAD_RIG.canvasSize;
  canvas.width = width;
  canvas.height = height;

  const rig = HEAD_RIG.stages[stage];
  const { cx, cy, rx, ry, rotation } = rig.faceSlot;
  const drawRect = getFaceDrawRect(rig.faceSlot);

  ctx.clearRect(0, 0, width, height);

  // 1. 찹쌀떡처럼 둥근 머리 실루엣 (실제 PNG 에셋이 없을 때의 기본 베이스)
  ctx.save();
  ctx.fillStyle = bodyColor;
  ctx.strokeStyle = '#4A3428';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(rig.headAnchor.x, rig.headAnchor.y, rx + 54, ry + 48, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // 2. 타원 마스크로 얼굴 이미지 합성
  ctx.save();
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, rotation, 0, Math.PI * 2);
  ctx.clip();
  ctx.drawImage(faceImage, drawRect.x, drawRect.y, drawRect.width, drawRect.height);
  ctx.restore();

  // 3. 얼굴 자리 외곽선
  ctx.save();
  ctx.strokeStyle = '#4A3428';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.ellipse(cx, cy, rx, ry, rotation, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}
