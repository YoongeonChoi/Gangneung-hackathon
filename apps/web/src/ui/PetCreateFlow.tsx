import React, { useEffect, useRef, useState } from 'react';
import { BALANCE, type Pet } from '@grooming/shared';
import { renderFaceCompositePreview } from '../scene/faceComposite.js';
import {
  getAudioDurationSec,
  validateVoiceFileClient,
} from '../media/audioValidator.js';
import { detectFaceCrop } from '../media/faceDetector.js';
import { convertHeicIfNeeded } from '../media/heicConverter.js';
import { cropAndEncodeFaceWebp, validateRawImageFile } from '../media/imageProcessor.js';
import { createPet } from '../net/petApi.js';

type Step = 'name' | 'photo' | 'voice' | 'confirm' | 'done';

export interface PetCreateFlowProps {
  apiBaseUrl?: string;
  onCreated?: (pet: Pet) => void;
}

export function PetCreateFlow({ apiBaseUrl, onCreated }: PetCreateFlowProps): React.ReactElement {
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

  const previewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const confirmCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoRequestIdRef = useRef(0);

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

  useEffect(() => {
    if (!facePreviewUrl) return;
    const targetCanvas =
      step === 'photo' ? previewCanvasRef.current : step === 'confirm' ? confirmCanvasRef.current : null;
    if (!targetCanvas) return;

    const img = new Image();
    img.onload = () => {
      renderFaceCompositePreview({ canvas: targetCanvas, faceImage: img });
    };
    img.src = facePreviewUrl;
  }, [facePreviewUrl, step]);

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
        setError('이미지를 불러올 수 없습니다.');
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
            value={name}
            maxLength={BALANCE.petName.maxLength}
            placeholder="이름을 입력하세요 (1~10자)"
            onChange={(e) => setName(e.target.value)}
          />
          <p className="counter">
            {trimmedName.length} / {BALANCE.petName.maxLength}
          </p>
          <button type="button" disabled={!isNameValid} onClick={() => setStep('photo')}>
            다음
          </button>
        </section>
      )}

      {step === 'photo' && (
        <section className="card" aria-label="2단계 사진 선택">
          <h2>2/3. 얼굴 사진</h2>
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp,image/heic,image/heif"
            onChange={handlePhotoChange}
          />
          {facePreviewUrl && <canvas ref={previewCanvasRef} className="preview-canvas" />}
          <label className="consent">
            <input
              type="checkbox"
              checked={consent}
              onChange={(e) => setConsent(e.target.checked)}
            />
            사진 사용에 동의합니다 (필수)
          </label>
          <div className="actions">
            <button type="button" onClick={() => setStep('name')}>
              이전
            </button>
            <button
              type="button"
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
          <input type="file" accept="audio/*" onChange={handleVoiceChange} />
          {voicePreviewUrl && <audio controls src={voicePreviewUrl} />}
          <div className="actions">
            <button type="button" onClick={() => setStep('photo')}>
              이전
            </button>
            <button type="button" onClick={() => setStep('confirm')}>
              {voiceFile ? '다음' : '건너뛰기'}
            </button>
          </div>
        </section>
      )}

      {step === 'confirm' && (
        <section className="card" aria-label="입력 정보 확인">
          <h2>입력 정보 확인</h2>
          <p>이름: {trimmedName}</p>
          {facePreviewUrl && <canvas ref={confirmCanvasRef} className="preview-canvas" />}
          <p>
            울음소리: {voiceFile ? voiceFile.name : '게임 기본 울음소리'}
          </p>
          {voicePreviewUrl && <audio controls src={voicePreviewUrl} />}
          <div className="actions">
            <button type="button" disabled={submitting} onClick={() => setStep('name')}>
              수정하기
            </button>
            <button type="button" disabled={submitting} onClick={handleConfirmCreate}>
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
