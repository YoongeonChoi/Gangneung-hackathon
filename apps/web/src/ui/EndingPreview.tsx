import React, { useState } from 'react';
import type { EndingSummary, PetColor, SeniorChoice } from '@grooming/shared';
import type { EndingPreviewKind } from '../debug.js';
import { EndingScreen, type EndingPetInfo } from './EndingScreen.js';
import { SeniorChoiceModal } from './SeniorChoiceModal.js';

/**
 * 디버그 전용(VITE_DEBUG=true, ?preview=…) 엔딩 화면 미리보기.
 * 서버 응답 대신 고정된 가짜 데이터로 화면만 보여 준다. 게임 상태는 바꾸지 않는다.
 */
const PREVIEW_PET: EndingPetInfo = {
  name: '초코',
  color: { tier: 'common', value: '#F5E6CC' },
  stage: 'senior',
};

const PREVIEW_SUMMARY: Record<'left' | 'released', EndingSummary> = {
  left: { days: 27, friendship: 8, topAction: 'alone' },
  released: { days: 110, friendship: 86, topAction: 'feed' },
};

const FAKE_LATENCY_MS = 600;

/** `&color=rainbow|gold|<hex>`로 몸 색을 바꿔 볼 수 있다 (legendary 그라데이션 확인용) */
function readPreviewColor(): PetColor | null {
  const value = new URLSearchParams(window.location.search).get('color');
  if (!value) return null;
  return { tier: value === 'rainbow' || value === 'gold' ? 'legendary' : 'common', value };
}

export function EndingPreview({
  initial,
  onExit,
}: {
  initial: EndingPreviewKind;
  onExit: () => void;
}): React.ReactElement {
  const [colorOverride] = useState(readPreviewColor);
  const [kind, setKind] = useState<EndingPreviewKind>(initial);
  const [pending, setPending] = useState(false);
  const [continued, setContinued] = useState(false);

  function handleChoose(choice: SeniorChoice): void {
    setPending(true);
    window.setTimeout(() => {
      setPending(false);
      if (choice === 'release') setKind('released');
      else setContinued(true);
    }, FAKE_LATENCY_MS);
  }

  const base: EndingPetInfo =
    kind === 'left'
      ? { ...PREVIEW_PET, stage: 'mature', color: { tier: 'uncommon', value: '#C9B6E4' } }
      : PREVIEW_PET;
  const pet = colorOverride ? { ...base, color: colorOverride } : base;

  return (
    <div className="preview">
      <p className="preview__badge">디버그 미리보기 · 서버와 연결되지 않음</p>
      {kind === 'senior' ? (
        <>
          <div className="card">
            <p>{continued ? '계속 키우기를 골랐어요. (미리보기)' : '메인 화면 자리'}</p>
          </div>
          {!continued && (
            <SeniorChoiceModal petName={pet.name} pending={pending} onChoose={handleChoose} />
          )}
        </>
      ) : (
        <EndingScreen
          key={kind}
          kind={kind}
          summary={PREVIEW_SUMMARY[kind]}
          pet={pet}
          faceUrl={null}
          voiceUrl={null}
          onRestart={async () => onExit()}
        />
      )}
    </div>
  );
}
