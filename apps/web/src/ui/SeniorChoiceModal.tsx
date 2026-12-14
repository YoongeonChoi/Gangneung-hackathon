import React, { useEffect, useId, useRef, useState } from 'react';
import { BALANCE, type SeniorChoice } from '@grooming/shared';
import { withJosa } from './korean.js';

export interface SeniorChoiceModalProps {
  petName: string;
  /** 서버 응답을 기다리는 중이면 true: 버튼을 모두 잠근다 */
  pending: boolean;
  error?: string | null;
  /** 서버에 { type: 'seniorChoice', choice }를 보낸다. 결과는 서버 state/ending으로만 반영 */
  onChoose: (choice: SeniorChoice) => void;
}

type Step = 'ask' | 'confirmRelease';

/** 노년기 선택 창: [방생] [계속 키우기]. 방생은 되돌릴 수 없어 한 번 더 확인한다 */
export function SeniorChoiceModal({
  petName,
  pending,
  error,
  onChoose,
}: SeniorChoiceModalProps): React.ReactElement {
  const [step, setStep] = useState<Step>('ask');
  const titleId = useId();
  const descId = useId();
  const firstButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    firstButtonRef.current?.focus();
  }, [step]);

  return (
    <div className="modal-backdrop">
      <section
        className="modal card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        {step === 'ask' ? (
          <>
            <h2 id={titleId} className="modal__title">
              {withJosa(petName, '이', '가')} 나이가 들었어요
            </h2>
            <p id={descId}>
              남은 시간을 넓은 들판에서 자유롭게 보내게 해 줄 수 있어요. 곁에 두고 계속 키워도
              괜찮아요.
            </p>
            <div className="modal__actions">
              <button
                ref={firstButtonRef}
                type="button"
                className="btn btn--primary"
                disabled={pending}
                onClick={() => setStep('confirmRelease')}
              >
                방생
              </button>
              <button
                type="button"
                className="btn btn--ghost"
                disabled={pending}
                onClick={() => onChoose('continue')}
              >
                {pending ? '보내는 중…' : '계속 키우기'}
              </button>
            </div>
            <p className="modal__hint">
              계속 키우면 {BALANCE.seniorPromptEvery}일 뒤에 다시 물어봐요.
            </p>
          </>
        ) : (
          <>
            <h2 id={titleId} className="modal__title">
              정말 방생할까요?
            </h2>
            <p id={descId}>방생하면 다시 데려올 수 없어요. 함께한 날들은 추억 카드로 남아요.</p>
            <div className="modal__actions">
              <button
                ref={firstButtonRef}
                type="button"
                className="btn btn--ghost"
                disabled={pending}
                onClick={() => setStep('ask')}
              >
                다시 생각하기
              </button>
              <button
                type="button"
                className="btn btn--primary"
                disabled={pending}
                onClick={() => onChoose('release')}
              >
                {pending ? '보내는 중…' : '방생하기'}
              </button>
            </div>
          </>
        )}
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
      </section>
    </div>
  );
}
