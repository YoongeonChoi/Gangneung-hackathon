/**
 * P1: HEIC/HEIF 이미지를 브라우저에서 처리 가능한 JPEG/PNG로 변환한다.
 * heic2any가 전역/동적 임포트로 제공되면 사용하고, 미설치 시 안내 오류를 반환한다.
 */
export function isHeicFile(file: File): boolean {
  return (
    file.type === 'image/heic' ||
    file.type === 'image/heif' ||
    /\.(heic|heif)$/i.test(file.name)
  );
}

type Heic2AnyFn = (options: { blob: Blob; toType?: string; quality?: number }) => Promise<Blob | Blob[]>;

export async function convertHeicIfNeeded(file: File): Promise<File> {
  if (!isHeicFile(file)) {
    return file;
  }

  const globalConverter = (globalThis as { heic2any?: Heic2AnyFn }).heic2any;
  if (!globalConverter) {
    throw new Error('HEIC 변환기(heic2any)가 로드되지 않았습니다. JPG 또는 PNG 사진을 사용해 주세요.');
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
