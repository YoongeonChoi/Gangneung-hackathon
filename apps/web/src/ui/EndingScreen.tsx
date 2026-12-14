import React, { useEffect, useId, useRef, useState } from 'react';
import type { EndingKind, EndingSummary, PetColor, Stage } from '@grooming/shared';
import { sound } from '../audio/sound.js';
import { createEndingStage, type EndingStage } from '../scene/ending/EndingStage.js';
import { renderPetPortrait } from '../scene/ending/portrait.js';
import { ACTION_LABELS, buildLeaveLetter, endingTitle } from './endingCopy.js';
import { withJosa } from './korean.js';

export interface EndingPetInfo {
  name: string;
  color: PetColor;
  stage: Stage;
}

export interface EndingScreenProps {
  kind: EndingKind;
  summary: EndingSummary;
  pet: EndingPetInfo;
  faceUrl: string | null;
  /** 서버 데이터 삭제 → 로컬 정리 → 생성 화면 이동. 실패하면 throw */
  onRestart: () => Promise<void>;
}

type Phase = 'scene' | 'reveal';

function usePrefersReducedMotion(): boolean {
  const [reduced] = useState(
    () =>
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  return reduced;
}

/** 엔딩 화면: 연출(떠남/방생) → 편지 또는 추억 카드 → 새로 키우기 */
export function EndingScreen(props: EndingScreenProps): React.ReactElement {
  const { kind, summary, pet, faceUrl, onRestart } = props;
  const [phase, setPhase] = useState<Phase>('scene');
  const reducedMotion = usePrefersReducedMotion();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const stageRef = useRef<EndingStage | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const revealRef = useRef<HTMLDivElement | null>(null);
  const titleId = useId();
  const { tier, value } = pet.color;

  // 엔딩이 열리면 초점을 엔딩 안으로, 연출이 끝나 건너뛰기 버튼이 사라지면 편지·추억 카드로 옮긴다
  useEffect(() => {
    (phase === 'scene' ? rootRef : revealRef).current?.focus();
  }, [phase]);

  // 색은 원시값으로 의존해, 부모가 같은 펫으로 다시 렌더해도 연출이 처음부터 다시 돌지 않게 한다
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const stage = createEndingStage({
      canvas,
      kind,
      look: { color: { tier, value }, stage: pet.stage },
      faceUrl,
      reducedMotion,
      onFinished: () => setPhase('reveal'),
    });
    stageRef.current = stage;
    return () => {
      stage.destroy();
      stageRef.current = null;
    };
  }, [kind, tier, value, pet.stage, faceUrl, reducedMotion]);

  // 떠남: 배경음악을 멈추고 울음소리(없으면 기본 울음소리)를 0.75로 한 번. 화면을 떠나면 배경음악을 다시 튼다
  useEffect(() => {
    if (kind !== 'left') return;
    return sound.playLeaveEnding();
  }, [kind]);

  const sceneLabel =
    kind === 'left'
      ? `${withJosa(pet.name, '이', '가')} 울타리를 넘어 떠나는 장면`
      : `${withJosa(pet.name, '이', '가')} 들판으로 걸어가는 장면`;

  return (
    // 게임 화면을 덮는 마지막 화면이라 모달 대화상자로 둔다(뒤의 게임 화면은 보조기기에서 가려진다)
    <div
      ref={rootRef}
      className={`ending ending--${kind}`}
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      tabIndex={-1}
    >
      <h2 id={titleId} className="ending__title">
        {endingTitle(kind, pet.name)}
      </h2>

      <div className="ending__stage">
        <canvas
          ref={canvasRef}
          className={`ending__canvas${kind === 'left' ? ' ending__canvas--broken' : ''}`}
          role="img"
          aria-label={sceneLabel}
        />
        {phase === 'scene' && (
          <button
            type="button"
            className="btn alt ending__skip"
            onClick={() => stageRef.current?.skip()}
          >
            건너뛰기
          </button>
        )}
      </div>

      {phase === 'reveal' && (
        <div ref={revealRef} className="ending__reveal" tabIndex={-1}>
          {kind === 'left' ? (
            <LeaveLetter name={pet.name} summary={summary} />
          ) : (
            <MemoryCard pet={pet} summary={summary} faceUrl={faceUrl} />
          )}
          <RestartPanel petName={pet.name} onRestart={onRestart} />
        </div>
      )}
    </div>
  );
}

function LeaveLetter({
  name,
  summary,
}: {
  name: string;
  summary: EndingSummary;
}): React.ReactElement {
  const letter = buildLeaveLetter(name, summary);
  return (
    <article className="letter" aria-label="떠난 편지">
      <p className="letter__greeting">{letter.greeting}</p>
      {letter.paragraphs.map((line) => (
        <p key={line}>{line}</p>
      ))}
      <p className="letter__signature">{letter.signature}</p>
    </article>
  );
}

function MemoryCard({
  pet,
  summary,
  faceUrl,
}: {
  pet: EndingPetInfo;
  summary: EndingSummary;
  faceUrl: string | null;
}): React.ReactElement {
  const portraitRef = useRef<HTMLCanvasElement | null>(null);
  const { tier, value } = pet.color;

  useEffect(() => {
    const canvas = portraitRef.current;
    if (!canvas) return;
    const look = { color: { tier, value }, stage: pet.stage, broken: false };
    return renderPetPortrait(canvas, look, faceUrl);
  }, [tier, value, pet.stage, faceUrl]);

  return (
    <article className="memory-card card" aria-label="추억 카드">
      <p className="memory-card__label">추억 카드</p>
      <canvas ref={portraitRef} className="memory-card__portrait" aria-hidden="true" />
      <h3 className="memory-card__name">{pet.name}</h3>
      <dl className="memory-card__stats">
        <div>
          <dt>함께한 일수</dt>
          <dd>{summary.days}일</dd>
        </div>
        <div>
          <dt>최종 우정도</dt>
          <dd>
            <span className="memory-card__gauge" aria-hidden="true">
              <span style={{ width: `${summary.friendship}%` }} />
            </span>
            {summary.friendship}
          </dd>
        </div>
        <div>
          <dt>가장 많이 한 행동</dt>
          <dd>{summary.topAction ? ACTION_LABELS[summary.topAction] : '기록 없음'}</dd>
        </div>
      </dl>
    </article>
  );
}

function RestartPanel({
  petName,
  onRestart,
}: {
  petName: string;
  onRestart: () => Promise<void>;
}): React.ReactElement {
  const [confirming, setConfirming] = useState(false);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleConfirm(): Promise<void> {
    setPending(true);
    setError(null);
    try {
      await onRestart();
    } catch (err) {
      setError(err instanceof Error ? err.message : '기록을 지우지 못했어요.');
      setPending(false);
    }
  }

  if (!confirming) {
    return (
      <div className="restart">
        <button type="button" className="btn" onClick={() => setConfirming(true)}>
          새로 키우기
        </button>
      </div>
    );
  }

  return (
    <div className="restart restart--confirm" role="group" aria-label="새로 키우기 확인">
      <p>
        새로 키우면 {withJosa(petName, '과', '와')} 함께한 기록, 친구 사진, 울음소리가 서버에서 모두
        지워져요.
      </p>
      <div className="modal__actions">
        <button
          type="button"
          className="btn alt"
          disabled={pending}
          onClick={() => setConfirming(false)}
        >
          취소
        </button>
        <button
          type="button"
          className="btn"
          disabled={pending}
          onClick={() => void handleConfirm()}
        >
          {pending ? '지우는 중…' : error ? '다시 시도' : '지우고 새로 키우기'}
        </button>
      </div>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
    </div>
  );
}
