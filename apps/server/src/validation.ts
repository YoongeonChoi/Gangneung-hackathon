import { BALANCE } from '@grooming/shared';

export interface ValidatedUpload {
  mime: string;
  bytes: Uint8Array;
}

export class UploadValidationError extends Error {
  constructor(
    message: string,
    public readonly status: number = 400,
  ) {
    super(message);
    this.name = 'UploadValidationError';
  }
}

function isWebpMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 12) return false;
  // RIFF....WEBP
  return (
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  );
}

export async function validateFaceFile(file: unknown): Promise<ValidatedUpload> {
  if (!(file instanceof File)) {
    throw new UploadValidationError('얼굴 사진(face)이 필요합니다.');
  }

  const allowed = BALANCE.upload.faceAllowedMimes as readonly string[];
  if (!allowed.includes(file.type)) {
    throw new UploadValidationError('얼굴 사진은 image/webp 형식만 허용됩니다.');
  }

  if (file.size <= 0 || file.size > BALANCE.upload.faceMaxBytes) {
    throw new UploadValidationError(
      `얼굴 사진 크기는 1B 이상 ${BALANCE.upload.faceMaxBytes}B 이하이어야 합니다.`,
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  if (!isWebpMagicBytes(bytes)) {
    throw new UploadValidationError('유효한 WebP 이미지 파일이 아닙니다.');
  }

  return { mime: file.type, bytes };
}

export async function validateVoiceFile(file: unknown): Promise<ValidatedUpload | null> {
  if (file === null || file === undefined) {
    return null;
  }
  if (!(file instanceof File)) {
    throw new UploadValidationError('울음소리(voice) 형식이 올바르지 않습니다.');
  }
  if (file.size === 0) {
    return null;
  }

  const allowed = BALANCE.upload.voiceAllowedMimes as readonly string[];
  if (!allowed.includes(file.type) && !file.type.startsWith('audio/')) {
    throw new UploadValidationError('울음소리는 오디오 파일만 허용됩니다.');
  }

  if (file.size > BALANCE.upload.voiceMaxBytes) {
    throw new UploadValidationError(
      `울음소리 파일 크기는 ${BALANCE.upload.voiceMaxBytes}B 이하이어야 합니다.`,
    );
  }

  const bytes = new Uint8Array(await file.arrayBuffer());
  return { mime: file.type, bytes };
}
