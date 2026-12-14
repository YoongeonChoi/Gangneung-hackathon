import React, { useEffect, useId, useRef, useState } from 'react';
import { useStore } from 'zustand';
import {
  BALANCE,
  ERROR_MESSAGES,
  type ActionType,
  type ConnectionEndingErrorCode,
  type Pet,
  type SettlementMessage,
} from '@grooming/shared';
import { sound } from '../audio/sound.js';
import { RoomScene } from '../scene/RoomScene.js';
import type { GameSession } from '../store/gameSession.js';
import {
  selectActionsLocked,
  selectEndingVisible,
  selectSeniorPromptOpen,
  type Toast,
} from '../store/gameStore.js';
import { EndingScreen } from './EndingScreen.js';
import {
  ACTION_BLOCK_SHORT,
  ACTION_DESCRIPTIONS,
  ACTION_ICONS,
  ACTION_LABELS,
  ACTION_ORDER,
  CONNECTION_ENDED_TEXT,
  CONNECTION_LABELS,
  EVENT_NAMES,
  GAUGE_ORDER,
  MOOD_LABELS,
  SLOT_LABELS,
  STAGE_LABELS,
  STAT_LABELS,
  WARNING_TEXT,
  actionBlockCode,
  actionCostText,
  actionEffectParts,
  eventEffectText,
  gaugeValue,
  isGoodEvent,
  shouldWarn,
  signed,
  type GaugeKey,
} from './gameText.js';
import { withJosa, withRo } from './korean.js';
import { SeniorChoiceModal } from './SeniorChoiceModal.js';

/** 토스트가 떠 있는 시간 (메인페이지와 같음) */
const TOAST_MS = 2200;

export interface GameScreenProps {
  session: GameSession;
  /** 엔딩 뒤 "새로 키우기": 서버 데이터 삭제 → 생성 화면. 실패하면 throw */
  onRestart: () => Promise<void>;
  /** 접속 정보가 틀리거나 펫이 지워졌을 때: 이 기기의 접속 정보만 지우고 생성 화면으로 */
  onForget: () => void;
}

/** 메인 화면: 상단 HUD / 장면 / 하단 행동 버튼 (메인페이지 index.html을 옮김) */
export function GameScreen({ session, onRestart, onForget }: GameScreenProps): React.ReactElement {
  const { store, controller, faceUrl } = session;
  const connection = useStore(store, (s) => s.connection);
  const pet = useStore(store, (s) => s.pet);
  const shown = useStore(store, (s) => s.shown);
  const anim = useStore(store, (s) => s.anim);
  const toast = useStore(store, (s) => s.toast);
  const settlement = useStore(store, (s) => s.settlement);
  const ending = useStore(store, (s) => s.ending);
  const seniorSending = useStore(store, (s) => s.seniorSending);
  const lastError = useStore(store, (s) => s.lastError);
  const blockedBy = useStore(store, (s) => s.blockedBy);
  const locked = useStore(store, selectActionsLocked);
  const seniorOpen = useStore(store, selectSeniorPromptOpen);
  const endingVisible = useStore(store, selectEndingVisible);
  const actionsRef = useRef<HTMLElement | null>(null);
  useFocusAfterModal(settlement !== null || seniorOpen, endingVisible, locked, actionsRef);

  useEffect(() => {
    session.start();
    return () => session.stop();
  }, [session]);

  const connectionEnded = blockedBy && (
    <ConnectionEndedModal reason={blockedBy} onForget={onForget} />
  );

  if (!shown) {
    return (
      <main className="screen screen--center">
        <p className="loading" role="status">
          {CONNECTION_LABELS[connection]}
          {connection === 'closed' ? '' : '…'}
        </p>
        {connectionEnded}
      </main>
    );
  }

  const endingPet = pet ?? shown;
  // 정산·노년기·엔딩·인증 창이 덮고 있으면 뒤의 게임 화면은 Tab과 화면 읽기에서 뺀다(aria-modal).
  // 소리 버튼은 창 위에 있어 그대로 쓴다
  const covered = settlement !== null || seniorOpen || endingVisible || connection === 'closed';

  return (
    <>
      <Hud pet={shown} inert={covered} />
      <main className={`scene${shown.mood === 'broken' ? ' broken-scene' : ''}`} inert={covered}>
        <RoomScene
          pet={shown}
          anim={anim}
          evening={settlement !== null}
          faceUrl={faceUrl}
          onTouch={() => sound.playTouch(shown.mood)}
        />
        <ToastView toast={toast} />
        {shouldWarn(shown) && (
          <div className="warn on" role="alert">
            {WARNING_TEXT}
          </div>
        )}
        <div className="conn">{CONNECTION_LABELS[connection]}</div>
      </main>
      <ActionGrid
        ref={actionsRef}
        pet={shown}
        locked={locked}
        inert={covered}
        onAct={controller.act}
      />

      {settlement && (
        <SettlementModal settlement={settlement} onClose={controller.closeSettlement} />
      )}
      {seniorOpen && (
        <SeniorChoiceModal
          petName={shown.name}
          pending={seniorSending}
          error={lastError}
          onChoose={controller.chooseSenior}
        />
      )}
      {endingVisible && ending && (
        <div className="screen screen--overlay">
          <EndingScreen
            kind={ending.kind}
            summary={ending.summary}
            pet={{ name: endingPet.name, color: endingPet.color, stage: endingPet.stage }}
            faceUrl={faceUrl}
            onRestart={async () => {
              // 서버가 지우면서 보내는 PET_NOT_FOUND 창이 엔딩 위로 뜨지 않게 먼저 연결을 닫는다
              session.stop();
              await onRestart();
            }}
          />
        </div>
      )}
      {connectionEnded}
    </>
  );
}

/**
 * 정산·노년기 창이 닫히면 초점이 문서 맨 앞(body)으로 떨어지지 않게 행동 버튼으로 옮긴다.
 * 닫은 직후에는 서버 응답을 기다리느라 버튼이 잠겨 있으므로, 풀릴 때까지 일과 메뉴에 두었다가 첫 버튼으로 옮긴다.
 * 엔딩 화면이 덮거나 사용자가 그사이 다른 곳으로 초점을 옮겼으면 그만둔다
 */
function useFocusAfterModal(
  open: boolean,
  covered: boolean,
  locked: boolean,
  menuRef: React.RefObject<HTMLElement | null>,
): void {
  const wasOpen = useRef(open);
  const pending = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) pending.current = true;
    wasOpen.current = open;
    const menu = menuRef.current;
    if (!pending.current || open || !menu) return;
    const active = document.activeElement;
    if (covered || (active && active !== document.body && active !== menu)) {
      pending.current = false;
      return;
    }
    const button = menu.querySelector<HTMLButtonElement>('.act:not(:disabled)');
    if (button) {
      button.focus();
      pending.current = false;
    } else {
      menu.focus();
    }
  }, [open, covered, locked, menuRef]);
}

function Hud({ pet, inert }: { pet: Pet; inert: boolean }): React.ReactElement {
  return (
    <header className="hud" inert={inert}>
      <div className="top">
        <h1 className="hud__name">{pet.name}</h1>
        <span className="chip">D+{pet.day}</span>
        <span className="chip">{STAGE_LABELS[pet.stage]}</span>
        <span className="grow" />
        <span className="chip">{SLOT_LABELS[pet.slot]}</span>
      </div>
      <div className="gauges">
        {GAUGE_ORDER.map((key) => (
          <Gauge key={key} stat={key} value={gaugeValue(pet, key)} />
        ))}
        <div className="mood">
          <i style={{ '--m': `var(--mood-${pet.mood})` } as React.CSSProperties} />
          <span>{MOOD_LABELS[pet.mood]}</span>
        </div>
      </div>
    </header>
  );
}

function Gauge({ stat, value }: { stat: GaugeKey; value: number }): React.ReactElement {
  const max = BALANCE.statRange.max;
  const label = STAT_LABELS[stat];
  return (
    <div className="g">
      <b>{label}</b>
      <div className="bar" role="img" aria-label={`${label} ${value}/${max}`}>
        <span
          className="fill"
          style={
            {
              width: `${(value / max) * 100}%`,
              '--c': `var(--stat-${stat})`,
            } as React.CSSProperties
          }
        />
        <em className="v" aria-hidden="true">
          {value}/{max}
        </em>
      </div>
    </div>
  );
}

function ToastView({ toast }: { toast: Toast | null }): React.ReactElement {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (!toast) return;
    setVisible(true);
    const timer = window.setTimeout(() => setVisible(false), TOAST_MS);
    return () => window.clearTimeout(timer);
  }, [toast]);

  return (
    <div className={`toast${visible ? ' on' : ''}`} role="status">
      {toast?.text}
    </div>
  );
}

/**
 * 행동 버튼 2×3. 아이콘 + 이름 + 체력 비용(막혔으면 짧은 이유), 자세한 설명은 툴팁.
 * 툴팁은 마우스를 올리거나 키보드로 포커스하면 열리고, 마우스가 없는 터치 화면은 `?` 버튼으로 연다
 */
function ActionGrid({
  ref,
  pet,
  locked,
  inert,
  onAct,
}: {
  ref: React.Ref<HTMLElement>;
  pet: Pet;
  locked: boolean;
  inert: boolean;
  onAct: (action: ActionType) => boolean;
}): React.ReactElement {
  const baseId = useId();
  const [openTip, setOpenTip] = useState<ActionType | null>(null);
  const shownTip = inert ? null : openTip;

  // 열린 툴팁은 `?` 밖을 누르거나 Esc를 누르면 닫는다(행동 버튼을 누르면 닫히고 행동도 한다)
  useEffect(() => {
    if (shownTip === null) return;
    const close = (event: PointerEvent | KeyboardEvent): void => {
      if (event instanceof KeyboardEvent) {
        if (event.key !== 'Escape') return;
      } else if (event.target instanceof Element && event.target.closest('.tip-toggle')) {
        // `?`를 누른 것은 그 버튼의 onClick이 열고 닫는다
        return;
      }
      setOpenTip(null);
    };
    document.addEventListener('pointerdown', close);
    document.addEventListener('keydown', close);
    return () => {
      document.removeEventListener('pointerdown', close);
      document.removeEventListener('keydown', close);
    };
  }, [shownTip]);

  return (
    <nav ref={ref} className="act-grid" aria-label="일과" tabIndex={-1} inert={inert}>
      {ACTION_ORDER.map((action) => {
        const code = actionBlockCode(pet, action);
        const tipId = `${baseId}-${action}`;
        return (
          <div className={`cell${shownTip === action ? ' cell--tip-open' : ''}`} key={action}>
            <button
              type="button"
              className="act"
              disabled={locked || code !== null}
              aria-describedby={tipId}
              onClick={() => onAct(action)}
            >
              <span className="ic" aria-hidden="true">
                {ACTION_ICONS[action]}
              </span>
              <span className="nm">{ACTION_LABELS[action]}</span>
              {code ? (
                <span className="why">{ACTION_BLOCK_SHORT[code]}</span>
              ) : (
                <span className="co">{actionCostText(action)}</span>
              )}
            </button>
            <button
              type="button"
              className="tip-toggle"
              aria-label={`${ACTION_LABELS[action]} 설명`}
              aria-expanded={shownTip === action}
              aria-controls={tipId}
              onClick={() => setOpenTip((current) => (current === action ? null : action))}
            >
              ?
            </button>
            <div className="tip" id={tipId} role="tooltip">
              <b>{ACTION_LABELS[action]}</b>
              {ACTION_DESCRIPTIONS[action]}
              <br />
              {actionEffectParts(action).map((part, index) => (
                <React.Fragment key={part}>
                  {/* 줄은 덩어리 사이(· 뒤)에서만 바뀐다: "체력 -5"의 "-5"만 넘어가지 않게 */}
                  {index > 0 && '\u00a0· '}
                  <span className="tip__fx">{part}</span>
                </React.Fragment>
              ))}
              {code && <div className="tw">{ERROR_MESSAGES[code]}</div>}
            </div>
          </div>
        );
      })}
    </nav>
  );
}

/** 정산 창: 스탯별 전날 → 오늘 값과 증감, 이벤트 카드, 기분·단계 변화, "다음 날로" */
function SettlementModal({
  settlement,
  onClose,
}: {
  settlement: SettlementMessage;
  onClose: () => void;
}): React.ReactElement {
  const titleId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const { before, after, events, moodChanged, stageChanged } = settlement;

  useEffect(() => {
    buttonRef.current?.focus();
  }, []);

  // 체력은 이벤트로 바뀌었을 때만 보여 준다 (하루가 지나도 줄지 않는다)
  const rows = GAUGE_ORDER.flatMap((key) => {
    const from = gaugeValue(before, key);
    const to = gaugeValue(after, key);
    return key === 'stamina' && from === to ? [] : [{ key, from, to, diff: to - from }];
  });

  return (
    <div className="modal on">
      <section className="card" role="dialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{settlement.day}일째 정산</h2>
        <div className="rows">
          {rows.map(({ key, from, to, diff }) => (
            <div className="row" key={key}>
              <span>{STAT_LABELS[key]}</span>
              <span>
                {from} → {to}
              </span>
              <b className={diff > 0 ? 'up' : diff < 0 ? 'dn' : undefined}>{signed(diff)}</b>
            </div>
          ))}
        </div>
        {events.map((event) => (
          <div className={`ev ev--${isGoodEvent(event) ? 'good' : 'bad'}`} key={event}>
            {isGoodEvent(event) ? '좋은 일' : '안 좋은 일'} · {EVENT_NAMES[event]}{' '}
            {/* 위 표의 증감은 하루 감소와 이벤트를 합친 값이라, 이벤트 몫을 따로 적는다 */}
            <span className="ev__fx">{eventEffectText(event)}</span>
          </div>
        ))}
        {moodChanged && <p>기분이 {withRo(MOOD_LABELS[after.mood])} 바뀌었어요</p>}
        {stageChanged && <p>{withJosa(STAGE_LABELS[stageChanged], '이', '가')} 되었어요</p>}
        <button ref={buttonRef} type="button" className="btn" onClick={onClose}>
          다음 날로
        </button>
      </section>
    </div>
  );
}

function ConnectionEndedModal({
  reason,
  onForget,
}: {
  reason: ConnectionEndingErrorCode;
  onForget: () => void;
}): React.ReactElement {
  const titleId = useId();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const text = CONNECTION_ENDED_TEXT[reason];
  // 뒤 화면이 inert라 초점을 창 안으로 옮긴다
  useEffect(() => {
    buttonRef.current?.focus();
  }, []);
  return (
    <div className="modal on">
      <section className="card" role="alertdialog" aria-modal="true" aria-labelledby={titleId}>
        <h2 id={titleId}>{text.title}</h2>
        <p>{text.body}</p>
        <button ref={buttonRef} type="button" className="btn" onClick={onForget}>
          새로 키우기
        </button>
      </section>
    </div>
  );
}
