import { BALANCE } from '@grooming/shared';
import type { CropArea } from './imageProcessor.js';

export interface FaceDetectionResult {
  crop: CropArea;
  detected: boolean;
}

export function getCenterSquareCrop(width: number, height: number): CropArea {
  const size = Math.min(width, height);
  return {
    x: Math.floor((width - size) / 2),
    y: Math.floor((height - size) / 2),
    width: size,
    height: size,
  };
}

interface NativeFaceDetector {
  detect(image: CanvasImageSource): Promise<Array<{ boundingBox: DOMRectReadOnly }>>;
}

export async function detectFaceCrop(
  image: HTMLImageElement,
): Promise<FaceDetectionResult> {
  const width = image.naturalWidth || image.width;
  const height = image.naturalHeight || image.height;

  const FaceDetectorCtor = (
    globalThis as { FaceDetector?: new (opts?: { fastMode?: boolean }) => NativeFaceDetector }
  ).FaceDetector;

  if (FaceDetectorCtor) {
    try {
      const detector = new FaceDetectorCtor({ fastMode: true });
      const faces = await detector.detect(image);
      const first = faces[0];
      if (first) {
        const box = first.boundingBox;
        const pad = Math.max(box.width, box.height) * BALANCE.upload.faceCropPaddingRatio;
        const size = Math.min(Math.max(box.width, box.height) + pad * 2, width, height);
        const cx = box.x + box.width / 2;
        const cy = box.y + box.height / 2;
        const x = Math.max(0, Math.min(width - size, cx - size / 2));
        const y = Math.max(0, Math.min(height - size, cy - size / 2));
        return {
          crop: { x: Math.round(x), y: Math.round(y), width: Math.round(size), height: Math.round(size) },
          detected: true,
        };
      }
    } catch {
      // 탐지 실패 시 중앙 크롭으로 폴백
    }
  }

  return {
    crop: getCenterSquareCrop(width, height),
    detected: false,
  };
}
