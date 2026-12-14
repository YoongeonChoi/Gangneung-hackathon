/**
 * HEIC/HEIF 사진 처리. 아이폰·맥 사진의 기본 형식이다.
 * Safari는 HEIC를 직접 읽으므로 그대로 넘기고, 읽지 못하는 브라우저(Chrome 등)에서는
 * 사진을 열 때 사용자용 안내를 띄운다. heic2any가 전역으로 있으면 JPEG로 바꿔서 쓴다.
 */
export function isHeicFile(file: File): boolean {
  return (
    file.type === 'image/heic' ||
    file.type === 'image/heif' ||
    /\.(heic|heif)$/i.test(file.name)
  );
}

/** HEIC를 읽지 못하는 브라우저에서 사진을 열지 못했을 때 */
export const HEIC_UNSUPPORTED_MESSAGE =
  '이 브라우저에서는 HEIC 사진을 열 수 없어요. JPG나 PNG 사진으로 골라 주세요.';

const IMAGE_LOAD_ERROR_MESSAGE = '이미지를 불러올 수 없습니다.';

/** 브라우저가 사진을 열지 못했을 때 보여줄 문구 */
export function imageLoadErrorMessage(file: File): string {
  return isHeicFile(file) ? HEIC_UNSUPPORTED_MESSAGE : IMAGE_LOAD_ERROR_MESSAGE;
}

type Heic2AnyFn = (options: { blob: Blob; toType?: string; quality?: number }) => Promise<Blob | Blob[]>;

export async function convertHeicIfNeeded(file: File): Promise<File> {
  if (!isHeicFile(file)) {
    return file;
  }

  const globalConverter = (globalThis as { heic2any?: Heic2AnyFn }).heic2any;
  if (!globalConverter) {
    // 변환기가 없으면 브라우저가 직접 읽게 둔다 (Safari). 못 읽으면 imageLoadErrorMessage로 안내한다
    return file;
  }

  const converted = await globalConverter({
    blob: file,
    toType: 'image/jpeg',
    quality: 0.92,
  });
  const blob = Array.isArray(converted) ? converted[0] : converted;
  if (!blob) {
    throw new Error('HEIC 이미지 변환에 실패했습니다.');
  }

  const nextName = file.name.replace(/\.(heic|heif)$/i, '.jpg');
  return new File([blob], nextName, { type: 'image/jpeg' });
}
