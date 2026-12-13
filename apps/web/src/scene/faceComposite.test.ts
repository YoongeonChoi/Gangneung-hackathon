import { describe, expect, it } from 'vitest';
import type { Stage } from '@grooming/shared';
import { getFaceDrawRect, HEAD_RIG } from './faceComposite.js';

describe('HEAD_RIG & faceComposite', () => {
  it('모든 성장 단계의 머리·얼굴 자리 좌표가 정의되어 있다', () => {
    const stages: Stage[] = ['infant', 'growing', 'mature', 'senior'];
    for (const stage of stages) {
      const rig = HEAD_RIG.stages[stage];
      expect(rig.faceSlot.rx).toBeGreaterThan(0);
      expect(rig.faceSlot.ry).toBeGreaterThan(0);
      expect(rig.faceSlot.cx).toBeLessThanOrEqual(HEAD_RIG.canvasSize.width);
      expect(rig.faceSlot.cy).toBeLessThanOrEqual(HEAD_RIG.canvasSize.height);
    }
  });

  it('타원 중심과 반지름으로 그리기 사각형을 정확히 계산한다', () => {
    const rect = getFaceDrawRect({ cx: 256, cy: 276, rx: 92, ry: 82, rotation: 0 });
    expect(rect).toEqual({
      x: 164,
      y: 194,
      width: 184,
      height: 164,
    });
  });
});
