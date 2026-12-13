import type { CropArea } from './imageProcessor.js';

export interface FaceDetectionResult {
  crop: CropArea;
  detected: boolean;
}

/**
 * 이미지 중앙 정사각형 기본 크롭 영역을 계산한다.
 */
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

/**
 * P1: 브라우저 FaceDetector(또는 MediaPipe Face Detector)가 있으면 얼굴 영역을 자동 탐지하고,
 * 없으면 중앙 정사각형 크롭으로 안전하게 폴백한다.
 */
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
        const pad = Math.max(box.width, box.height) * 0.25;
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
