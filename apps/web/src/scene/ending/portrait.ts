import { drawPet, type PetLook } from './draw.js';
import { readScenePalette } from './palette.js';

const PORTRAIT_SIZE = 480;
const PORTRAIT_POSE = { x: PORTRAIT_SIZE / 2, y: 450, scale: 0.78, rotation: 0, alpha: 1 };

/** 추억 카드용 정지 초상화. 얼굴 이미지가 늦게 오면 한 번 더 그린다. 정리 함수를 돌려준다 */
export function renderPetPortrait(
  canvas: HTMLCanvasElement,
  look: PetLook,
  faceUrl: string | null,
): () => void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => undefined;
  canvas.width = PORTRAIT_SIZE;
  canvas.height = PORTRAIT_SIZE;
  const palette = readScenePalette();

  const draw = (face: CanvasImageSource | null) => {
    ctx.clearRect(0, 0, PORTRAIT_SIZE, PORTRAIT_SIZE);
    drawPet(ctx, PORTRAIT_POSE, 0, look, face, palette);
  };
  draw(null);

  if (!faceUrl) return () => undefined;
  let active = true;
  const img = new Image();
  img.decoding = 'async';
  img.onload = () => {
    if (active) draw(img);
  };
  img.src = faceUrl;
  return () => {
    active = false;
  };
}
