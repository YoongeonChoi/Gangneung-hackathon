import React, { useEffect, useRef, useState } from 'react';
import { BALANCE, type Pet, type PetColor } from '@grooming/shared';
import { PetFigure } from '../scene/PetFigure.js';
import {
  getAudioDurationSec,
  validateVoiceFileClient,
} from '../media/audioValidator.js';
import { detectFaceCrop } from '../media/faceDetector.js';
import { convertHeicIfNeeded, imageLoadErrorMessage } from '../media/heicConverter.js';
import { cropAndEncodeFaceWebp, validateRawImageFile } from '../media/imageProcessor.js';
import { clearPetCredentials, createPet, deletePet, loadPetCredentials } from '../net/petApi.js';

type Step = 'name' | 'photo' | 'voice' | 'confirm' | 'done';

/** 몸 색은 서버가 뽑으므로, 미리보기는 가장 흔한 첫 색(크림)으로 메인 화면 캐릭터에 얼굴을 얹어 보여 준다 */
const PREVIEW_COLOR: PetColor = {
  tier: 'common',
  value: BALANCE.colorTiers[0]?.values[0] ?? 'rainbow',
};

function FacePreview({ faceUrl }: { faceUrl: string }): React.ReactElement {
  return (
    <div className="pet-preview" role="img" aria-label="얼굴을 얹은 캐릭터 미리보기">
      <PetFigure key={faceUrl} color={PREVIEW_COLOR} faceUrl={faceUrl} />
    </div>
  );
}

export interface PetCreateFlowProps {
  apiBaseUrl?: string;
  onCreated?: (pet: Pet) => void;
  /** 생성 완료 화면의 "키우러 가기" */
  onStart?: () => void;
}

export function PetCreateFlow({
  apiBaseUrl,
  onCreated,
  onStart,
}: PetCreateFlowProps): React.ReactElement {
  const [step, setStep] = useState<Step>('name');
  const [name, setName] = useState('');
  const [faceBlob, setFaceBlob] = useState<Blob | null>(null);
  const [facePreviewUrl, setFacePreviewUrl] = useState<string | null>(null);
  const [consent, setConsent] = useState(false);
  const [voiceFile, setVoiceFile] = useState<File | null>(null);
  const [voicePreviewUrl, setVoicePreviewUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [createdPet, setCreatedPet] = useState<Pet | null>(null);

  const photoRequestIdRef = useRef(0);
  // 만드는 중에 F1로 처음으로 돌아가면 이 화면이 사라진다. 그 뒤에 생긴 펫은 지워야 한다
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (facePreviewUrl) URL.revokeObjectURL(facePreviewUrl);
    };
  }, [facePreviewUrl]);

  useEffect(() => {
    return () => {
      if (voicePreviewUrl) URL.revokeObjectURL(voicePreviewUrl);
    };
  }, [voicePreviewUrl]);

  const trimmedName = name.trim();
  const isNameValid =
    trimmedName.length >= BALANCE.petName.minLength &&
    trimmedName.length <= BALANCE.petName.maxLength;

  async function handlePhotoChange(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    setError(null);
    const rawFile = e.target.files?.[0];
    if (!rawFile) return;

    const validationError = validateRawImageFile(rawFile);
    if (validationError) {
      setError(validationError);
      return;
    }

    const reqId = ++photoRequestIdRef.current;

    try {
      const usableFile = await convertHeicIfNeeded(rawFile);
      if (reqId !== photoRequestIdRef.current) return;
      const url = URL.createObjectURL(usableFile);
      const img = new Image();
      img.onload = async () => {
        try {
          const { crop } = await detectFaceCrop(img);
          const webpBlob = await cropAndEncodeFaceWebp(img, crop);
          if (reqId !== photoRequestIdRef.current) return;
          const nextPreviewUrl = URL.createObjectURL(webpBlob);
          setFaceBlob(webpBlob);
          setFacePreviewUrl(nextPreviewUrl);
        } catch (err) {
          if (reqId === photoRequestIdRef.current) {
            setError(err instanceof Error ? err.message : '사진 가공에 실패했습니다.');
          }
        } finally {
          URL.revokeObjectURL(url);
        }
      };
      img.onerror = () => {
        URL.revokeObjectURL(url);
        if (reqId === photoRequestIdRef.current) setError(imageLoadErrorMessage(usableFile));
      };
      img.src = url;
    } catch (err) {
      setError(err instanceof Error ? err.message : '사진 처리에 실패했습니다.');
    }
  }

  async function handleVoiceChange(e: React.ChangeEvent<HTMLInputElement>): Promise<void> {
    setError(null);
    const file = e.target.files?.[0];
    if (!file) return;

    const validationError = validateVoiceFileClient(file);
    if (validationError) {
      setError(validationError);
      return;
    }

    try {
      const duration = await getAudioDurationSec(file);
      if (duration > BALANCE.upload.voiceMaxDurationSec) {
        setError(`울음소리는 ${BALANCE.upload.voiceMaxDurationSec}초 이하만 업로드할 수 있습니다.`);
        return;
      }
      setVoiceFile(file);
      setVoicePreviewUrl(URL.createObjectURL(file));
    } catch (err) {
      setError(err instanceof Error ? err.message : '오디오 파일 확인에 실패했습니다.');
    }
  }

  async function handleConfirmCreate(): Promise<void> {
    if (!faceBlob || !isNameValid || !consent) return;
    setError(null);
    setSubmitting(true);
    try {
      const res = await createPet(
        { name: trimmedName, face: faceBlob, voice: voiceFile, consent },
        apiBaseUrl,
      );
      if (!mountedRef.current) {
        // 사진이 서버에 남지 않게 지우고, 이 기기에 저장된 접근 정보도 이 펫 것이면 비운다
        void deletePet({ petId: res.petId, token: res.token }, apiBaseUrl).catch(() => undefined);
        if (loadPetCredentials()?.petId === res.petId) clearPetCredentials();
        return;
      }
      setCreatedPet(res.pet);
      setStep('done');
      onCreated?.(res.pet);
    } catch (err) {
      setError(err instanceof Error ? err.message : '캐릭터 생성에 실패했습니다.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="create-flow">
      {step === 'name' && (
        <section className="card" aria-label="1단계 이름 입력">
          <h2>1/3. 캐릭터 이름</h2>
          <input
            type="text"
            aria-label="캐릭터 이름"
            value={name}
            maxLength={BALANCE.petName.maxLength}
            placeholder="이름을 입력하세요 (1~10자)"
            onChange={(e) => setName(e.target.value)}
          />
          <p className="counter">
            {trimmedName.length} / {BALANCE.petName.maxLength}
          </p>
          <button type="button" className="btn" disabled={!isNameValid} onClick={() => setStep('photo')}>
            다음
          </button>
        </section>
      )}

      {step === 'photo' && (
        <section className="card" aria-label="2단계 사진 선택">
          <h2>2/3. 얼굴 사진</h2>
          <input
            type="file"
            aria-label="얼굴 사진 고르기"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={handlePhotoChange}
          />
          {facePreviewUrl && <FacePreview faceUrl={facePreviewUrl} />}
          <label className="consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            사진 사용에 동의합니다 (필수)
          </label>
          <div className="actions">
            <button type="button" className="btn alt" onClick={() => setStep('name')}>
              이전
            </button>
            <button
              type="button"
              className="btn"
              disabled={!faceBlob || !consent}
              onClick={() => setStep('voice')}
            >
              다음
            </button>
          </div>
        </section>
      )}

      {step === 'voice' && (
        <section className="card" aria-label="3단계 울음소리 선택">
          <h2>3/3. 울음소리 (선택)</h2>
          <input
            type="file"
            aria-label="울음소리 파일 고르기"
            accept="audio/*"
            onChange={handleVoiceChange}
          />
          {voicePreviewUrl && <audio controls src={voicePreviewUrl} />}
          <div className="actions">
            <button type="button" className="btn alt" onClick={() => setStep('photo')}>
              이전
            </button>
            <button type="button" className="btn" onClick={() => setStep('confirm')}>
              {voiceFile ? '다음' : '건너뛰기'}
            </button>
          </div>
        </section>
      )}

      {step === 'confirm' && (
        <section className="card" aria-label="입력 정보 확인">
          <h2>입력 정보 확인</h2>
          <p>이름: {trimmedName}</p>
          {facePreviewUrl && <FacePreview faceUrl={facePreviewUrl} />}
          <p>
            울음소리: {voiceFile ? voiceFile.name : '게임 기본 울음소리'}
          </p>
          {voicePreviewUrl && <audio controls src={voicePreviewUrl} />}
          <div className="actions">
            <button type="button" className="btn alt" disabled={submitting} onClick={() => setStep('name')}>
              수정하기
            </button>
            <button type="button" className="btn" disabled={submitting} onClick={handleConfirmCreate}>
              {submitting ? '생성 중...' : '확인'}
            </button>
          </div>
        </section>
      )}

      {step === 'done' && createdPet && (
        <section className="card" aria-label="생성 완료">
          <h2>{createdPet.name} 탄생!</h2>
          <p>색상 등급: {createdPet.color.tier}</p>
          <p>배고픔: {createdPet.stats.hunger} / 행복도: {createdPet.stats.happiness}</p>
          {onStart && (
            <button type="button" className="btn" onClick={onStart}>
              키우러 가기
            </button>
          )}
        </section>
      )}

      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
