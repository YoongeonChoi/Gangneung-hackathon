import { describe, expect, it } from 'vitest';
import { mulberry32 } from '@grooming/shared';
import {
  MAX_FRAME_SEC,
  PEN,
  PET_WIDTH_BASE,
  PET_WIDTH_GROW,
  WALK_MAX,
  WALK_MIN,
  createWalker,
  petPlacement,
  stepWalker,
  toScreen,
} from './room.js';

describe('방 장면 좌표', () => {
  it('우리 바닥 네 꼭짓점이 장면 좌표의 우리 꼭짓점과 맞는다', () => {
    expect(toScreen(0, 0)).toEqual(PEN.back);
    expect(toScreen(1, 0)).toEqual(PEN.right);
    expect(toScreen(0, 1)).toEqual(PEN.left);
    expect(toScreen(1, 1)).toEqual(PEN.front);
  });
});

describe('우리 안 걷기', () => {
  it('오래 걸어도 우리 가장자리 여백 안에 머문다', () => {
    const random = mulberry32(7);
    const walker = createWalker(random);
    for (let i = 0; i < 20_000; i += 1) {
      stepWalker(walker, MAX_FRAME_SEC, 1, random);
      expect(walker.u).toBeGreaterThanOrEqual(WALK_MIN);
      expect(walker.u).toBeLessThanOrEqual(WALK_MAX);
      expect(walker.v).toBeGreaterThanOrEqual(WALK_MIN);
      expect(walker.v).toBeLessThanOrEqual(WALK_MAX);
    }
  });

  it('가장자리에 닿으면 그 축의 방향을 뒤집는다', () => {
    const walker = { u: WALK_MAX - 0.001, v: 0.5, du: 0.3, dv: 0.3, t: 0 };
    stepWalker(walker, 0.05, 1, () => 0);
    expect(walker.u).toBe(WALK_MAX);
    expect(walker.du).toBeLessThan(0);
    expect(walker.dv).toBeGreaterThan(0);
  });

  it('속도 배율 0이면 움직이지 않는다', () => {
    const walker = createWalker(() => 0.9);
    stepWalker(walker, 0.05, 0);
    expect([walker.u, walker.v]).toEqual([0.5, 0.5]);
  });
});

describe('펫 배치', () => {
  it('앞쪽일수록 크게 그리고, 흔들림을 끄면 기울지 않는다', () => {
    const back = petPlacement({ u: WALK_MIN, v: WALK_MIN, du: 0, dv: 0, t: 1 }, false);
    const front = petPlacement({ u: WALK_MAX, v: WALK_MAX, du: 0, dv: 0, t: 1 }, false);
    expect(front.width).toBeGreaterThan(back.width);
    expect(back.width).toBeCloseTo(PET_WIDTH_BASE + PET_WIDTH_GROW * WALK_MIN);
    expect(back.rotateDeg).toBe(0);
    expect(front.top).toBeGreaterThan(back.top);
  });

  it('가운데에 서면 장면 가로 가운데, 기분 표시는 머리 위에 있다', () => {
    const place = petPlacement({ u: 0.5, v: 0.5, du: 0, dv: 0, t: 0.3 }, true);
    expect(place.left).toBeCloseTo(50);
    expect(place.fxTop).toBeLessThan(place.top - place.width);
    expect(Math.abs(place.rotateDeg)).toBeGreaterThan(0);
  });
});
