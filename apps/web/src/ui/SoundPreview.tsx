import React, { useEffect, useRef, useState } from 'react';
import type { ActionType, Mood } from '@grooming/shared';
import { sound, useAudioUnlocked } from '../audio/sound.js';
import { ACTION_LABELS } from './endingCopy.js';

/**
 * 디버그 전용(VITE_DEBUG=true, ?preview=sound) 소리 미리보기.
 * 상황별 소리를 눌러 들어 본다. 게임 상태는 바꾸지 않고, 올린 울음소리 파일은 이 탭 안에서만 쓴다.
 */
const MOODS: { mood: Mood; label: string }[] = [
  { mood: 'happy', label: '행복' },
  { mood: 'angry', label: '분노' },
  { mood: 'annoyed', label: '짜증' },
  { mood: 'broken', label: '멘헤라' },
];

const ACTIONS: ActionType[] = ['feed', 'snack', 'play', 'wash', 'sleep', 'alone'];

export function SoundPreview({ onExit }: { onExit: () => void }): React.ReactElement {
  const unlocked = useAudioUnlocked();
  const [mood, setMood] = useState<Mood>('happy');
  const [bgmOn, setBgmOn] = useState(() => sound.isBgmPlaying());
  const [petCry, setPetCry] = useState(() => sound.usesPetCry());
  const leaveCleanup = useRef<(() => void) | null>(null);

  // 닫으면 앱 기본 상태(배경음악 켜짐, 기본 울음소리)로 돌린다
  useEffect(
    () => () => {
      leaveCleanup.current?.();
      sound.startBgm();
      void sound.setPetCry(null);
    },
    [],
  );

  function playLeave(): void {
    leaveCleanup.current?.();
    leaveCleanup.current = sound.playLeaveEnding();
    setBgmOn(false);
  }

  function toggleBgm(): void {
    leaveCleanup.current = null;
    if (sound.isBgmPlaying()) sound.stopBgm();
    else sound.startBgm();
    setBgmOn(sound.isBgmPlaying());
  }

  async function choosePetCry(file: File | null): Promise<void> {
    await sound.setPetCry(file);
    setPetCry(sound.usesPetCry());
  }

  return (
    <div className="preview sound-preview">
      <p className="preview__badge">디버그 미리보기 · 서버와 연결되지 않음</p>
      <h2 className="sound-preview__title">소리 미리보기</h2>
      <p role="status" className="sound-preview__status">
        {unlocked ? '소리가 켜졌어요.' : '아무 곳이나 한 번 누르면 소리가 켜져요.'}
      </p>

      <fieldset className="card sound-preview__group">
        <legend>기분</legend>
        <div className="sound-preview__row">
          {MOODS.map((item) => (
            <label key={item.mood} className="sound-preview__mood">
              <input
                type="radio"
                name="preview-mood"
                checked={mood === item.mood}
                onChange={() => setMood(item.mood)}
              />
              {item.label}
            </label>
          ))}
        </div>
      </fieldset>

      <section className="card sound-preview__group" aria-label="캐릭터">
        <div className="sound-preview__row">
          <button type="button" className="btn btn--ghost" onClick={() => sound.playTouch(mood)}>
            터치
          </button>
          <button
            type="button"
            className="btn btn--ghost"
            onClick={() => sound.playAction('feed', mood, true)}
          >
            거부
          </button>
        </div>
        <div className="sound-preview__row">
          {ACTIONS.map((action) => (
            <button
              key={action}
              type="button"
              className="btn btn--ghost"
              onClick={() => sound.playAction(action, mood, false)}
            >
              {ACTION_LABELS[action]}
            </button>
          ))}
        </div>
      </section>

      <section className="card sound-preview__group" aria-label="진행">
        <div className="sound-preview__row">
          <button type="button" className="btn btn--ghost" onClick={() => sound.playSettle()}>
            정산
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => sound.playEvent(true)}>
            좋은 이벤트
          </button>
          <button type="button" className="btn btn--ghost" onClick={() => sound.playEvent(false)}>
            나쁜 이벤트
          </button>
          <button type="button" className="btn btn--ghost" onClick={playLeave}>
            떠남 엔딩
          </button>
        </div>
        <div className="sound-preview__row">
          <button
            type="button"
            className="btn btn--primary"

            onClick={toggleBgm}
          >
            배경음악 {bgmOn ? '끄기' : '켜기'}
          </button>
        </div>
      </section>

      <section className="card sound-preview__group" aria-label="울음소리">
        <p className="sound-preview__status">
          울음소리: {petCry ? '올린 파일 (음량 맞춤)' : '기본 울음소리'}
        </p>
        <div className="sound-preview__row">
          <label className="btn btn--ghost sound-preview__file">
            파일로 바꾸기
            <input
              type="file"
              accept="audio/*"
              onChange={(event) => {
                const file = event.target.files?.[0] ?? null;
                // 같은 파일을 다시 골라도 onChange가 오도록 비운다
                event.target.value = '';
                void choosePetCry(file);
              }}
            />
          </label>
          <button type="button" className="btn btn--ghost" onClick={() => void choosePetCry(null)}>
            기본으로
          </button>
        </div>
      </section>

      <button type="button" className="btn btn--ghost" onClick={onExit}>
        미리보기 닫기
      </button>
    </div>
  );
}
