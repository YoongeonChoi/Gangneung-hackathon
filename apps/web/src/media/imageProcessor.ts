import { BALANCE } from '@grooming/shared';

export interface CropArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

export const FACE_OUTPUT_SIZE = 256;

export function validateRawImageFile(file: File): string | null {
  const maxOriginalBytes = 10 * 1024 * 1024; // 10MB (GAME_RULES.md)
  if (file.size > maxOriginalBytes) {
    return '사진 파일은 10MB 이하만 업로드할 수 있습니다.';
  }
  const allowed = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
  const isHeicExt = /\.(heic|heif)$/i.test(file.name);
  if (!allowed.includes(file.type) && !isHeicExt) {
    return 'JPG, PNG, WebP, HEIC 형식의 사진만 지원합니다.';
  }
  return null;
}

/**
 * 선택된 크롭 영역을 256x256 WebP Blob(<= 200KB)으로 가공한다.
 */
export async function cropAndEncodeFaceWebp(
  image: CanvasImageSource,
  crop: CropArea,
): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = FACE_OUTPUT_SIZE;
  canvas.height = FACE_OUTPUT_SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('2D 캔버스 컨텍스트를 생성할 수 없습니다.');
  }

  ctx.drawImage(
    image,
    crop.x,
    crop.y,
    crop.width,
    crop.height,
    0,
    0,
    FACE_OUTPUT_SIZE,
    FACE_OUTPUT_SIZE,
  );

  let quality = 0.9;
  while (quality >= 0.4) {
    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, 'image/webp', quality),
    );
    if (!blob) {
      throw new Error('WebP 변환에 실패했습니다.');
    }
    if (blob.size <= BALANCE.upload.faceMaxBytes) {
      return blob;
    }
    quality -= 0.1;
  }

  throw new Error('이미지 용량이 200KB를 초과합니다. 다른 사진을 선택해 주세요.');
}
