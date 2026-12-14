import React, { useEffect, useId, useRef, useState } from 'react';
import { sound, useSoundSettings } from '../audio/sound.js';

const SLIDER_STEP = 5;

/** 화면 오른쪽 위의 음소거 버튼 + 음량 패널(전체·배경음악·효과음). 값은 localStorage['go:audio']에 남는다 */
export function SoundControls(): React.ReactElement {
  const settings = useSoundSettings();
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const toggleRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== 'Escape') return;
      setOpen(false);
      toggleRef.current?.focus();
    };
    const onPointerDown = (event: PointerEvent): void => {
      if (event.target instanceof Node && rootRef.current?.contains(event.target)) return;
      setOpen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('pointerdown', onPointerDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('pointerdown', onPointerDown);
    };
  }, [open]);

  return (
    <div className="sound-controls" ref={rootRef} role="group" aria-label="소리">
      <div className="sound-controls__buttons">
        <button
          type="button"
          className="sound-controls__btn"
          aria-label="음소거"
          aria-pressed={settings.muted}
          onClick={() => sound.toggleMute()}
        >
          <SpeakerIcon muted={settings.muted} />
        </button>
        <button
          type="button"
          ref={toggleRef}
          className="sound-controls__btn"
          aria-label="음량 조절"
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen((value) => !value)}
        >
          <SlidersIcon />
        </button>
      </div>

      {open && (
        <div id={panelId} className="sound-controls__panel card">
          <VolumeSlider
            label="전체"
            value={settings.master}
            onChange={(master) => sound.updateSettings({ master })}
          />
          <VolumeSlider
            label="배경음악"
            value={settings.bgm}
            onChange={(bgm) => sound.updateSettings({ bgm })}
          />
          <VolumeSlider
            label="효과음"
            value={settings.sfx}
            onChange={(sfx) => sound.updateSettings({ sfx })}
          />
          {settings.muted && (
            <p className="sound-controls__note">
              음소거 중이에요. 스피커 버튼을 누르면 다시 들려요.
            </p>
          )}
        </div>
      )}
    </div>
  );
}

function VolumeSlider({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}): React.ReactElement {
  const id = useId();
  const percent = Math.round(value * 100);
  return (
    <div className="volume">
      <label className="volume__label" htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        className="volume__range"
        type="range"
        min={0}
        max={100}
        step={SLIDER_STEP}
        value={percent}
        aria-valuetext={`${percent}%`}
        onChange={(event) => onChange(Number(event.target.value) / 100)}
      />
      <output className="volume__value" htmlFor={id}>
        {percent}
      </output>
    </div>
  );
}

function SpeakerIcon({ muted }: { muted: boolean }): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" className="sound-icon">
      <path className="sound-icon__fill" d="M4 9.5h3.5L12 5.5v13l-4.5-4H4z" />
      {muted ? (
        <path d="M16 9.5l5 5M21 9.5l-5 5" />
      ) : (
        <path d="M15.5 9a4 4 0 0 1 0 6M18 6.5a7.5 7.5 0 0 1 0 11" />
      )}
    </svg>
  );
}

function SlidersIcon(): React.ReactElement {
  return (
    <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" className="sound-icon">
      <path d="M6 4v16M12 4v16M18 4v16" />
      <circle cx="6" cy="14" r="2.2" />
      <circle cx="12" cy="8" r="2.2" />
      <circle cx="18" cy="16" r="2.2" />
    </svg>
  );
}
