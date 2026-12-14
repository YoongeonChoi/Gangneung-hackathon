import type { PetColor, Stage } from '@grooming/shared';
import {
  PET_ARM_ENDS,
  PET_ARMS,
  PET_BODY,
  PET_FACE,
  PET_FOOT,
  PET_HEAD,
  PET_LEGS,
  PET_OUTLINE,
  PET_SHADOW,
  PET_SHADOW_ALPHA,
  type RoundRect,
} from '../petShape.js';
import type { ScenePalette } from './palette.js';
import { CAGE_RIGHT_X, FLOOR_Y, SCENE_SIZE, type Pose } from './timeline.js';

/** 캐릭터 외곽선 두께 (DESIGN --outline, 1080 기준) */
const OUTLINE = PET_OUTLINE;
const VIGNETTE_ALPHA = 0.55;

/** 메인 장면 캐릭터(petShape.ts)를 엔딩 장면 크기로 키우는 배율 */
const PET_DRAW_SCALE = 1.3;

/** P0는 한 세트를 단계별로 크기만 바꿔 쓴다 (DESIGN 5.2) */
const STAGE_SCALE: Record<Stage, number> = {
  infant: 0.7,
  growing: 0.85,
  mature: 1,
  senior: 0.95,
};

export interface PetLook {
  color: PetColor;
  stage: Stage;
  broken: boolean;
}

/** petShape 좌표(viewBox) → 발밑 중앙이 원점인 로컬 좌표 */
const local = (x: number, y: number): [number, number] => [x - PET_FOOT.x, y - PET_FOOT.y];
const HEAD = { x: PET_HEAD.cx - PET_FOOT.x, y: PET_HEAD.cy - PET_FOOT.y, r: PET_HEAD.r };

function ellipsePath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  rx: number,
  ry: number,
  rotation = 0,
): void {
  ctx.beginPath();
  ctx.ellipse(x, y, rx, ry, rotation, 0, Math.PI * 2);
}

function fillAndStroke(
  ctx: CanvasRenderingContext2D,
  fill: string | CanvasGradient,
  ink: string,
): void {
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = OUTLINE;
  ctx.strokeStyle = ink;
  ctx.stroke();
}

function roundRectPath(ctx: CanvasRenderingContext2D, shape: RoundRect): void {
  const [x, y] = local(shape.x, shape.y);
  ctx.beginPath();
  ctx.roundRect(x, y, shape.width, shape.height, shape.r);
}

/** 몸 색: hex는 그대로, legendary 무지개·황금은 그라데이션 (DESIGN 5.4) */
function bodyFill(
  ctx: CanvasRenderingContext2D,
  color: PetColor,
  palette: ScenePalette,
): string | CanvasGradient {
  if (color.value === 'rainbow') {
    const gradient = ctx.createLinearGradient(-HEAD.r, 0, HEAD.r, 0);
    palette.rainbow.forEach((stop, i, all) => gradient.addColorStop(i / (all.length - 1), stop));
    return gradient;
  }
  if (color.value === 'gold') {
    const gradient = ctx.createLinearGradient(-HEAD.r, 0, HEAD.r, 0);
    gradient.addColorStop(0, palette.goldLight);
    gradient.addColorStop(1, palette.goldDark);
    return gradient;
  }
  return color.value;
}

/** 사진이 없을 때 기본 얼굴 (메인 장면 PetFigure와 같음). 멘헤라면 입꼬리가 내려간다 */
function drawPlaceholderFace(
  ctx: CanvasRenderingContext2D,
  broken: boolean,
  palette: ScenePalette,
): void {
  ctx.beginPath();
  ctx.arc(HEAD.x, HEAD.y, HEAD.r, 0, Math.PI * 2);
  ctx.fillStyle = palette.petFace;
  ctx.fill();

  ctx.save();
  ctx.translate(-PET_FOOT.x, -PET_FOOT.y);
  ctx.fillStyle = palette.petOutline;
  for (const eye of PET_FACE.eyes) {
    ellipsePath(ctx, eye.cx, eye.cy, eye.rx, eye.ry);
    ctx.fill();
  }
  ctx.fillStyle = palette.petGlint;
  for (const glint of PET_FACE.glints) {
    ellipsePath(ctx, glint.cx, glint.cy, glint.r, glint.r);
    ctx.fill();
  }
  if (!broken) {
    ctx.globalAlpha *= PET_FACE.cheekAlpha;
    ctx.fillStyle = palette.petCheek;
    for (const cheek of PET_FACE.cheeks) {
      ellipsePath(ctx, cheek.cx, cheek.cy, cheek.rx, cheek.ry);
      ctx.fill();
    }
  }
  ctx.restore();

  ctx.save();
  ctx.translate(-PET_FOOT.x, -PET_FOOT.y);
  ctx.lineWidth = OUTLINE;
  ctx.strokeStyle = palette.petOutline;
  ctx.stroke(new Path2D(broken ? PET_FACE.frown : PET_FACE.smile));
  ctx.restore();
}

/** 노년기 지팡이: 오른손에서 바닥으로 */
function drawCane(ctx: CanvasRenderingContext2D, palette: ScenePalette): void {
  const hand = PET_ARM_ENDS[1].to;
  const [hx, hy] = local(hand[0], hand[1]);
  ctx.beginPath();
  ctx.moveTo(hx + 6, hy - 18);
  ctx.lineTo(hx + 30, 0);
  ctx.moveTo(hx + 6, hy - 18);
  ctx.quadraticCurveTo(hx - 8, hy - 44, hx - 22, hy - 24);
  ctx.lineCap = 'round';
  ctx.lineWidth = OUTLINE * 3;
  ctx.strokeStyle = palette.petOutline;
  ctx.stroke();
  ctx.lineWidth = OUTLINE * 1.5;
  ctx.strokeStyle = palette.fence;
  ctx.stroke();
}

/**
 * 캐릭터 한 마리를 pose 위치에 그린다. 메인 장면과 같은 치비 모양(petShape.ts):
 * 그림자 → 다리 → 팔 → 몸통 → 머리(얼굴 사진) → 소품
 */
export function drawPet(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  shakeX: number,
  look: PetLook,
  face: CanvasImageSource | null,
  palette: ScenePalette,
): void {
  const scale = pose.scale * STAGE_SCALE[look.stage] * PET_DRAW_SCALE;
  const fill = bodyFill(ctx, look.color, palette);
  const ink = palette.petOutline;

  ctx.save();
  ctx.globalAlpha = pose.alpha;
  ctx.translate(pose.x + shakeX, pose.y);
  ctx.scale(scale, scale);

  ctx.save();
  ctx.globalAlpha = pose.alpha * PET_SHADOW_ALPHA;
  const [sx, sy] = local(PET_SHADOW.cx, PET_SHADOW.cy);
  ellipsePath(ctx, sx, sy, PET_SHADOW.rx, PET_SHADOW.ry);
  ctx.fillStyle = ink;
  ctx.fill();
  ctx.restore();

  ctx.rotate(pose.rotation);
  ctx.lineJoin = 'round';

  for (const leg of PET_LEGS) {
    roundRectPath(ctx, leg);
    fillAndStroke(ctx, fill, ink);
  }
  ctx.save();
  ctx.translate(-PET_FOOT.x, -PET_FOOT.y);
  for (const arm of PET_ARMS) {
    const path = new Path2D(arm);
    ctx.fillStyle = fill;
    ctx.fill(path);
    ctx.lineWidth = OUTLINE;
    ctx.strokeStyle = ink;
    ctx.stroke(path);
  }
  ctx.restore();
  roundRectPath(ctx, PET_BODY);
  fillAndStroke(ctx, fill, ink);

  if (face) {
    ctx.save();
    ctx.beginPath();
    ctx.arc(HEAD.x, HEAD.y, HEAD.r, 0, Math.PI * 2);
    ctx.clip();
    ctx.drawImage(face, HEAD.x - HEAD.r, HEAD.y - HEAD.r, HEAD.r * 2, HEAD.r * 2);
    ctx.restore();
  } else {
    drawPlaceholderFace(ctx, look.broken, palette);
  }
  ctx.beginPath();
  ctx.arc(HEAD.x, HEAD.y, HEAD.r, 0, Math.PI * 2);
  ctx.lineWidth = OUTLINE;
  ctx.strokeStyle = ink;
  ctx.stroke();

  if (look.stage === 'senior') drawCane(ctx, palette);
  ctx.restore();
}

// ── 배경 ──

const ROOM = {
  wallBottom: 560,
  penLeft: SCENE_SIZE - CAGE_RIGHT_X,
  penRight: CAGE_RIGHT_X,
  backRailY: 600,
};
const FRONT_RAIL = { top: 800, bottom: 850 };
const POST_COUNT = 6;
const POST_WIDTH = 22;

/** 우리 양 끝을 포함해 기둥을 고르게 세운다 */
function postXs(): number[] {
  const gap = (ROOM.penRight - ROOM.penLeft) / (POST_COUNT - 1);
  return Array.from({ length: POST_COUNT }, (_, i) => ROOM.penLeft + gap * i);
}

function drawPost(
  ctx: CanvasRenderingContext2D,
  x: number,
  top: number,
  bottom: number,
  p: ScenePalette,
): void {
  ctx.beginPath();
  ctx.roundRect(x - POST_WIDTH / 2, top, POST_WIDTH, bottom - top, POST_WIDTH / 2);
  fillAndStroke(ctx, p.fence, p.ink);
}

function drawRail(
  ctx: CanvasRenderingContext2D,
  x1: number,
  x2: number,
  y: number,
  p: ScenePalette,
): void {
  ctx.beginPath();
  ctx.roundRect(x1, y, x2 - x1, POST_WIDTH, POST_WIDTH / 2);
  fillAndStroke(ctx, p.fence, p.ink);
}

/** 방 구석 + 우리 뒷울타리 + 방석 (캐릭터 뒤) */
export function drawRoomBack(ctx: CanvasRenderingContext2D, p: ScenePalette): void {
  ctx.fillStyle = p.wall;
  ctx.fillRect(0, 0, SCENE_SIZE, ROOM.wallBottom);
  ctx.fillStyle = p.floor;
  ctx.fillRect(0, ROOM.wallBottom, SCENE_SIZE, SCENE_SIZE - ROOM.wallBottom);

  for (const x of postXs()) {
    drawPost(ctx, x, ROOM.backRailY - 60, ROOM.backRailY + 110, p);
  }
  drawRail(ctx, ROOM.penLeft - 20, ROOM.penRight + 20, ROOM.backRailY, p);

  ellipsePath(ctx, SCENE_SIZE / 2, FLOOR_Y + 10, 220, 44);
  fillAndStroke(ctx, p.cushion, p.ink);
}

/** 우리 앞울타리와 오른쪽 옆울타리 (캐릭터 앞) */
export function drawRoomFront(ctx: CanvasRenderingContext2D, p: ScenePalette): void {
  for (const x of postXs()) {
    drawPost(ctx, x, FRONT_RAIL.top - 40, FRONT_RAIL.bottom + 60, p);
  }
  drawRail(ctx, ROOM.penLeft - 20, ROOM.penRight + 20, FRONT_RAIL.top, p);
  drawRail(ctx, ROOM.penLeft - 20, ROOM.penRight + 20, FRONT_RAIL.bottom, p);
}

/** 떠난 자리(방석 위)에 남은 편지 봉투. 앞울타리보다 먼저 그린다 */
export function drawEnvelope(ctx: CanvasRenderingContext2D, p: ScenePalette): void {
  const w = 120;
  const h = 80;
  const x = SCENE_SIZE / 2 - w / 2;
  const y = FRONT_RAIL.top + 10 - h;
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  fillAndStroke(ctx, p.surface, p.ink);
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w / 2, y + h * 0.55);
  ctx.lineTo(x + w, y);
  ctx.lineWidth = OUTLINE;
  ctx.strokeStyle = p.ink;
  ctx.stroke();
}

/** 멘헤라 비네트 (DESIGN 4.2) */
export function drawVignette(ctx: CanvasRenderingContext2D, p: ScenePalette): void {
  const c = SCENE_SIZE / 2;
  const gradient = ctx.createRadialGradient(c, c, SCENE_SIZE * 0.3, c, c, SCENE_SIZE * 0.75);
  gradient.addColorStop(0, 'transparent');
  gradient.addColorStop(1, p.ink);
  ctx.save();
  ctx.globalAlpha = VIGNETTE_ALPHA;
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, SCENE_SIZE, SCENE_SIZE);
  ctx.restore();
}

const HORIZON_Y = 600;
const PATH_VANISH = { x: 700, y: HORIZON_Y };

/** 들판: 하늘 → 언덕 → 풀밭 → 지평선으로 이어지는 길 */
export function drawField(ctx: CanvasRenderingContext2D, p: ScenePalette): void {
  const sky = ctx.createLinearGradient(0, 0, 0, HORIZON_Y);
  sky.addColorStop(0, p.sky);
  sky.addColorStop(1, p.skyLow);
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, SCENE_SIZE, HORIZON_Y);

  ellipsePath(ctx, 860, 190, 80, 80);
  ctx.fillStyle = p.goldLight;
  ctx.fill();

  ctx.fillStyle = p.grassDark;
  ellipsePath(ctx, 220, HORIZON_Y + 20, 360, 90);
  ctx.fill();
  ellipsePath(ctx, 860, HORIZON_Y + 30, 420, 110);
  ctx.fill();

  ctx.fillStyle = p.grass;
  ctx.fillRect(0, HORIZON_Y, SCENE_SIZE, SCENE_SIZE - HORIZON_Y);

  ctx.beginPath();
  ctx.moveTo(SCENE_SIZE / 2 - 200, SCENE_SIZE);
  ctx.quadraticCurveTo(560, 780, PATH_VANISH.x - 8, PATH_VANISH.y);
  ctx.lineTo(PATH_VANISH.x + 8, PATH_VANISH.y);
  ctx.quadraticCurveTo(700, 780, SCENE_SIZE / 2 + 220, SCENE_SIZE);
  ctx.closePath();
  ctx.fillStyle = p.floor;
  ctx.fill();
}

const PETAL_COUNT = 14;
const PETAL_FALL_MS = 6000;

/** 바람에 날리는 꽃잎. 시간에 대한 결정적 위치라 프레임마다 다시 계산한다 */
export function drawPetals(ctx: CanvasRenderingContext2D, ms: number, p: ScenePalette): void {
  ctx.save();
  ctx.fillStyle = p.blush;
  for (let i = 0; i < PETAL_COUNT; i += 1) {
    const phase = (((ms / PETAL_FALL_MS + i / PETAL_COUNT) % 1) + 1) % 1;
    const x = ((i * 397) % SCENE_SIZE) + Math.sin((phase + i) * Math.PI * 2) * 40 - phase * 120;
    const y = phase * SCENE_SIZE;
    ellipsePath(ctx, x, y, 10, 6, phase * Math.PI * 4);
    ctx.fill();
  }
  ctx.restore();
}
