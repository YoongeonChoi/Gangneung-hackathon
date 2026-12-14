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
    <div className="modal on">
      <section
        className="card"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={descId}
      >
        {step === 'ask' ? (
          <>
            <h2 id={titleId}>이제 보내줄까요?</h2>
            <p id={descId}>
              함께한 시간이 길어졌어요. {withJosa(petName, '을', '를')} 방생하거나{' '}
              {BALANCE.seniorPromptEvery}일 더 키울 수 있어요.
            </p>
            <div className="modal__actions">
              <button
                ref={firstButtonRef}
                type="button"
                className="btn"
                disabled={pending}
                onClick={() => setStep('confirmRelease')}
              >
                방생
              </button>
              <button
                type="button"
                className="btn alt"
                disabled={pending}
                onClick={() => onChoose('continue')}
              >
                {pending ? '보내는 중…' : '계속 키우기'}
              </button>
            </div>
          </>
        ) : (
          <>
            <h2 id={titleId}>정말 방생할까요?</h2>
            <p id={descId}>방생하면 다시 데려올 수 없어요. 함께한 날들은 추억 카드로 남아요.</p>
            <div className="modal__actions">
              <button
                ref={firstButtonRef}
                type="button"
                className="btn alt"
                disabled={pending}
                onClick={() => setStep('ask')}
              >
                다시 생각하기
              </button>
              <button
                type="button"
                className="btn"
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
