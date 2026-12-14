import type { PetColor, Stage } from '@grooming/shared';
import { HEAD_RIG } from '../faceComposite.js';
import type { ScenePalette } from './palette.js';
import { CAGE_RIGHT_X, FLOOR_Y, SCENE_SIZE, type Pose } from './timeline.js';

/** 캐릭터 외곽선 두께 (DESIGN --outline, 1080 기준) */
const OUTLINE = 4;
const SHADOW_ALPHA = 0.25;
const BLUSH_ALPHA = 0.35;
const VIGNETTE_ALPHA = 0.55;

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

// 캐릭터 로컬 좌표 (발밑 중앙 = 0,0, 위쪽이 음수)
const BODY = { cy: -125, rx: 190, ry: 135 };
const HEAD_CY = -330;
const HEAD_PAD = { x: 54, y: 48 };
const LEG = { dx: 72, cy: -16, rx: 44, ry: 28 };
const ARM = { dx: 178, cy: -140, rx: 36, ry: 50, tilt: 0.35 };
const EAR = { dx: 112, dy: -118, rx: 34, ry: 46, tilt: 0.45 };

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

/** 몸 색: hex는 그대로, legendary 무지개·황금은 그라데이션 (DESIGN 5.4) */
function bodyFill(
  ctx: CanvasRenderingContext2D,
  color: PetColor,
  palette: ScenePalette,
): string | CanvasGradient {
  if (color.value === 'rainbow') {
    const gradient = ctx.createLinearGradient(-BODY.rx, 0, BODY.rx, 0);
    palette.rainbow.forEach((stop, i, all) => gradient.addColorStop(i / (all.length - 1), stop));
    return gradient;
  }
  if (color.value === 'gold') {
    const gradient = ctx.createLinearGradient(0, HEAD_CY - BODY.ry, 0, 0);
    gradient.addColorStop(0, palette.goldLight);
    gradient.addColorStop(1, palette.goldDark);
    return gradient;
  }
  return color.value;
}

function drawPlaceholderFace(
  ctx: CanvasRenderingContext2D,
  cy: number,
  rx: number,
  ry: number,
  broken: boolean,
  palette: ScenePalette,
): void {
  ellipsePath(ctx, 0, cy, rx, ry);
  ctx.fillStyle = palette.surface;
  ctx.fill();
  ctx.fillStyle = palette.ink;
  ellipsePath(ctx, -rx * 0.35, cy - ry * 0.1, rx * 0.08, ry * 0.1);
  ctx.fill();
  ellipsePath(ctx, rx * 0.35, cy - ry * 0.1, rx * 0.08, ry * 0.1);
  ctx.fill();
  ctx.beginPath();
  if (broken) {
    ctx.arc(0, cy + ry * 0.45, rx * 0.18, 1.15 * Math.PI, 1.85 * Math.PI);
  } else {
    ctx.arc(0, cy + ry * 0.2, rx * 0.18, 0.15 * Math.PI, 0.85 * Math.PI);
  }
  ctx.lineWidth = OUTLINE;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
}

function drawCane(ctx: CanvasRenderingContext2D, palette: ScenePalette): void {
  ctx.beginPath();
  ctx.moveTo(ARM.dx + 30, ARM.cy + 20);
  ctx.lineTo(ARM.dx + 70, 0);
  ctx.moveTo(ARM.dx + 30, ARM.cy + 20);
  ctx.quadraticCurveTo(ARM.dx + 10, ARM.cy - 30, ARM.dx - 10, ARM.cy);
  ctx.lineCap = 'round';
  ctx.lineWidth = OUTLINE * 4;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();
  ctx.lineWidth = OUTLINE * 2;
  ctx.strokeStyle = palette.fence;
  ctx.stroke();
}

/** 컷아웃 캐릭터 한 마리를 pose 위치에 그린다 (그림자 → 다리 → 몸통 → 팔 → 머리 → 얼굴 → 귀 → 소품) */
export function drawPet(
  ctx: CanvasRenderingContext2D,
  pose: Pose,
  shakeX: number,
  look: PetLook,
  face: CanvasImageSource | null,
  palette: ScenePalette,
): void {
  const scale = pose.scale * STAGE_SCALE[look.stage];
  const rig = HEAD_RIG.stages[look.stage].faceSlot;
  const faceCy = HEAD_CY + (rig.cy - HEAD_RIG.stages[look.stage].headAnchor.y);
  const fill = bodyFill(ctx, look.color, palette);

  ctx.save();
  ctx.globalAlpha = pose.alpha;
  ctx.translate(pose.x + shakeX, pose.y);
  ctx.scale(scale, scale);

  ctx.save();
  ctx.globalAlpha = pose.alpha * SHADOW_ALPHA;
  ellipsePath(ctx, 0, 0, BODY.rx * 0.9, 26);
  ctx.fillStyle = palette.ink;
  ctx.fill();
  ctx.restore();

  ctx.rotate(pose.rotation);

  for (const side of [-1, 1]) {
    ellipsePath(ctx, side * LEG.dx, LEG.cy, LEG.rx, LEG.ry);
    fillAndStroke(ctx, fill, palette.ink);
  }
  ellipsePath(ctx, 0, BODY.cy, BODY.rx, BODY.ry);
  fillAndStroke(ctx, fill, palette.ink);
  for (const side of [-1, 1]) {
    ellipsePath(ctx, side * ARM.dx, ARM.cy, ARM.rx, ARM.ry, side * ARM.tilt);
    fillAndStroke(ctx, fill, palette.ink);
  }

  const headRx = rig.rx + HEAD_PAD.x;
  const headRy = rig.ry + HEAD_PAD.y;
  for (const side of [-1, 1]) {
    ellipsePath(ctx, side * EAR.dx, HEAD_CY + EAR.dy, EAR.rx, EAR.ry, side * EAR.tilt);
    fillAndStroke(ctx, fill, palette.ink);
  }
  ellipsePath(ctx, 0, HEAD_CY, headRx, headRy);
  fillAndStroke(ctx, fill, palette.ink);

  if (face) {
    ctx.save();
    ellipsePath(ctx, 0, faceCy, rig.rx, rig.ry);
    ctx.clip();
    ctx.drawImage(face, -rig.rx, faceCy - rig.ry, rig.rx * 2, rig.ry * 2);
    ctx.restore();
  } else {
    drawPlaceholderFace(ctx, faceCy, rig.rx, rig.ry, look.broken, palette);
  }
  ellipsePath(ctx, 0, faceCy, rig.rx, rig.ry);
  ctx.lineWidth = OUTLINE;
  ctx.strokeStyle = palette.ink;
  ctx.stroke();

  if (!look.broken) {
    ctx.save();
    ctx.globalAlpha = pose.alpha * BLUSH_ALPHA;
    ctx.fillStyle = palette.blush;
    for (const side of [-1, 1]) {
      ellipsePath(ctx, side * rig.rx * 0.72, faceCy + rig.ry * 0.45, rig.rx * 0.2, rig.ry * 0.12);
      ctx.fill();
    }
    ctx.restore();
  }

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
