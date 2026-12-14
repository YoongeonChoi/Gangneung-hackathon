import { describe, expect, it } from 'vitest';
import {
  BROKEN_SCALE,
  CAGE_RIGHT_X,
  FLOOR_Y,
  LEAVE_PHASES,
  LEAVE_TOTAL_MS,
  RELEASE_TOTAL_MS,
  SCENE_SIZE,
  leaveFrame,
  power1InOut,
  releaseFrame,
} from './timeline.js';

describe('power1InOut', () => {
  it('양 끝과 가운데 값, 범위 밖 입력을 다룬다', () => {
    expect(power1InOut(0)).toBe(0);
    expect(power1InOut(0.5)).toBe(0.5);
    expect(power1InOut(1)).toBe(1);
    expect(power1InOut(-1)).toBe(0);
    expect(power1InOut(2)).toBe(1);
    expect(power1InOut(0.25)).toBeLessThan(0.25);
    expect(power1InOut(0.75)).toBeGreaterThan(0.75);
  });
});

describe('leaveFrame (떠남)', () => {
  it('처음에는 우리 가운데에서 작아진 채 ±2px 안에서 떤다', () => {
    for (let ms = 0; ms < LEAVE_PHASES.shiverEnd; ms += 37) {
      const frame = leaveFrame(ms);
      expect(frame.pose.x).toBe(SCENE_SIZE / 2);
      expect(frame.pose.y).toBe(FLOOR_Y);
      expect(frame.pose.scale).toBeCloseTo(BROKEN_SCALE);
      expect(Math.abs(frame.shakeX)).toBeLessThanOrEqual(2);
    }
  });

  it('오른쪽으로만 움직이고, 울타리를 넘을 때 바닥보다 높이 뜬다', () => {
    let prevX = -Infinity;
    let highest = FLOOR_Y;
    for (let ms = 0; ms <= LEAVE_TOTAL_MS; ms += 50) {
      const { pose } = leaveFrame(ms);
      expect(pose.x).toBeGreaterThanOrEqual(prevX);
      prevX = pose.x;
      if (Math.abs(pose.x - CAGE_RIGHT_X) < 40) highest = Math.min(highest, pose.y);
    }
    expect(highest).toBeLessThan(FLOOR_Y - 100);
  });

  it('끝나면 화면 밖으로 나가 보이지 않는다', () => {
    const end = leaveFrame(LEAVE_TOTAL_MS);
    expect(end.done).toBe(true);
    expect(end.visible).toBe(false);
    expect(end.pose.x).toBeGreaterThan(SCENE_SIZE);
    expect(leaveFrame(LEAVE_TOTAL_MS - 1).done).toBe(false);
  });

  it('reduced motion이면 떨림과 걸음 출렁임을 끈다', () => {
    for (let ms = 0; ms < LEAVE_TOTAL_MS; ms += 41) {
      const frame = leaveFrame(ms, true);
      expect(frame.shakeX).toBe(0);
      if (ms < LEAVE_PHASES.walkEnd || ms >= LEAVE_PHASES.hopEnd) {
        expect(frame.pose.y).toBe(FLOOR_Y);
      }
    }
  });
});

describe('releaseFrame (방생)', () => {
  it('지평선 쪽으로 가며 계속 작아지고 마지막에 사라진다', () => {
    let prevScale = Infinity;
    for (let ms = 0; ms <= RELEASE_TOTAL_MS; ms += 50) {
      const { pose } = releaseFrame(ms);
      expect(pose.scale).toBeLessThanOrEqual(prevScale);
      expect(pose.alpha).toBeGreaterThanOrEqual(0);
      expect(pose.alpha).toBeLessThanOrEqual(1);
      prevScale = pose.scale;
    }
    const end = releaseFrame(RELEASE_TOTAL_MS);
    expect(end.done).toBe(true);
    expect(end.pose.alpha).toBe(0);
    expect(end.pose.y).toBeLessThan(releaseFrame(0).pose.y);
  });

  it('reduced motion이면 갸웃거림이 없다', () => {
    expect(releaseFrame(600, true).pose.rotation).toBe(0);
    expect(releaseFrame(600).pose.rotation).not.toBe(0);
  });
});
