import { BALANCE } from '@grooming/shared';

export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export function validateRawImageFile(file: File): string | null {
  if (file.size > BALANCE.upload.rawImageMaxBytes) {
    return '사진 파일은 10MB 이하만 업로드할 수 있습니다.';
  }
  const allowed = BALANCE.upload.rawImageAllowedMimes as readonly string[];
  const isHeicExt = /\.(heic|heif)$/i.test(file.name);
  if (!allowed.includes(file.type) && !isHeicExt) {
    return 'JPG, PNG, WebP, HEIC 형식의 사진만 지원합니다.';
  }
  return null;
}

function encodeCanvas(
  canvas: HTMLCanvasElement,
  mime: 'image/webp' | 'image/jpeg',
  quality: number,
): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, mime, quality));
}

/**
 * 선택된 크롭 영역을 256x256 WebP(iOS Safari 등 미지원 시 JPEG) Blob(<= 200KB)으로 가공한다.
 */
export async function cropAndEncodeFaceWebp(
  image: CanvasImageSource,
  crop: CropArea,
): Promise<Blob> {
  const size = BALANCE.upload.faceOutputSize;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D 캔버스 컨텍스트를 생성할 수 없습니다.');
  }

  ctx.drawImage(image, crop.x, crop.y, crop.width, crop.height, 0, 0, size, size);

  let targetMime: 'image/webp' | 'image/jpeg' = 'image/webp';
  let quality: number = BALANCE.upload.faceQualityStart;

  while (quality >= BALANCE.upload.faceQualityMin - 1e-6) {
    const blob = await encodeCanvas(canvas, targetMime, quality);
    if (!blob) {
      throw new Error('이미지 변환에 실패했습니다.');
    }
    if (targetMime === 'image/webp' && blob.type !== 'image/webp') {
      targetMime = 'image/jpeg';
      continue;
    }
    if (blob.size <= BALANCE.upload.faceMaxBytes) {
      return blob;
    }
    quality -= BALANCE.upload.faceQualityStep;
  }

  throw new Error('이미지 용량이 200KB를 초과합니다. 다른 사진을 선택해 주세요.');
}
