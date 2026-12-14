import React, { useEffect, useRef, useState } from 'react';
import type { Mood, Pet } from '@grooming/shared';
import { PET_ANIM_MS, PET_REACTION_DELAY_MS, type PetAnimKind } from './petMotion.js';
import { PetFigure } from './PetFigure.js';
import {
  BROKEN_SPEED,
  FLOOR_PATH,
  MAX_FRAME_SEC,
  PEN,
  PEN_DIAMOND,
  REDUCED_SPEED,
  createWalker,
  fencePath,
  floorGridPath,
  petPlacement,
  stepWalker,
} from './room.js';

/** 머리 위 기분 표시 (DESIGN 4.2) */
const MOOD_FX: Record<Mood, string> = { happy: '', angry: '💢', annoyed: '☁️', broken: '' };

const GRID = floorGridPath();
const BACK_FENCES = [fencePath(PEN.back, PEN.right), fencePath(PEN.back, PEN.left)];
const FRONT_FENCES = [fencePath(PEN.right, PEN.front), fencePath(PEN.left, PEN.front)];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
  );
}

function Fence({ d }: { d: string }): React.ReactElement {
  return (
    <>
      <path d={d} className="ol" />
      <path d={d} className="wd" />
    </>
  );
}

/** 방 구석(ㄱ자 벽) + 바닥 + 매트 + 뒷울타리. 펫보다 뒤에 그린다 */
function RoomBack(): React.ReactElement {
  return (
    <svg className="stage" viewBox="0 0 1080 1080" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        <clipPath id="room-floor-clip">
          <path d={FLOOR_PATH} />
        </clipPath>
      </defs>
      <g transform="matrix(1,-0.5,0,1,0,270)">
        <rect x="0" y="-400" width="540" height="820" className="room-wall-l" />
        <rect x="130" y="-10" width="200" height="170" rx="6" className="frame room-window" />
        <path d="M230 -10V160M130 75H330" className="frame" fill="none" />
        <rect x="0" y="388" width="540" height="32" className="room-base" />
      </g>
      <g transform="matrix(1,0.5,0,1,0,-270)">
        <rect x="540" y="-400" width="540" height="820" className="room-wall-r" />
        <rect x="720" y="-20" width="150" height="120" rx="6" className="frame room-art" />
        <rect x="540" y="388" width="540" height="32" className="room-base" />
      </g>
      <path d="M540 0V420" className="seam" />
      <path d={FLOOR_PATH} className="room-floor" />
      <path d={GRID} clipPath="url(#room-floor-clip)" className="grid" />
      <path d={PEN_DIAMOND} transform="translate(0 16)" className="room-mat-shadow" />
      <path d={PEN_DIAMOND} className="frame room-mat" />
      {BACK_FENCES.map((d) => (
        <Fence key={d} d={d} />
      ))}
    </svg>
  );
}

/** 앞울타리. 펫보다 앞에 그린다 */
function RoomFront(): React.ReactElement {
  return (
    <svg className="stage" viewBox="0 0 1080 1080" preserveAspectRatio="none" aria-hidden="true">
      {FRONT_FENCES.map((d) => (
        <Fence key={d} d={d} />
      ))}
    </svg>
  );
}

export interface RoomSceneProps {
  pet: Pet;
  /** 재생 중인 동작. 없으면 우리 안을 돌아다닌다 */
  anim: { kind: PetAnimKind; id: number } | null;
  /** 정산 창이 열려 있으면 저녁(남색) */
  evening: boolean;
  faceUrl: string | null;
  onTouch: () => void;
}

/**
 * 메인 장면: 방 구석 + 우리 + 돌아다니는 펫 (메인페이지 장면을 옮김).
 * 위치는 매 프레임 DOM에 직접 쓴다(React 상태 밖). 동작은 data-a, 기분은 data-m으로 CSS가 그린다.
 */
export function RoomScene({
  pet,
  anim,
  evening,
  faceUrl,
  onTouch,
}: RoomSceneProps): React.ReactElement {
  const petRef = useRef<HTMLButtonElement | null>(null);
  const fxRef = useRef<HTMLDivElement | null>(null);
  const [walker] = useState(() => createWalker());
  const [reduced] = useState(prefersReducedMotion);
  const motion = useRef({ walking: true, speed: 1 });

  useEffect(() => {
    motion.current = {
      walking: anim === null,
      speed: (pet.mood === 'broken' ? BROKEN_SPEED : 1) * (reduced ? REDUCED_SPEED : 1),
    };
  }, [anim, pet.mood, reduced]);

  useEffect(() => {
    let frame = 0;
    let last: number | null = null;
    const tick = (now: number): void => {
      const dt = last === null ? 0 : Math.min(MAX_FRAME_SEC, (now - last) / 1000);
      last = now;
      const { walking, speed } = motion.current;
      if (walking) stepWalker(walker, dt, speed);
      const place = petPlacement(walker, walking && !reduced);
      const petEl = petRef.current;
      if (petEl) {
        petEl.style.left = `${place.left}%`;
        petEl.style.top = `${place.top}%`;
        petEl.style.width = `${place.width}%`;
        petEl.style.rotate = `${place.rotateDeg}deg`;
      }
      const fxEl = fxRef.current;
      if (fxEl) {
        fxEl.style.left = `${place.left}%`;
        fxEl.style.top = `${place.fxTop}%`;
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [walker, reduced]);

  const fx = MOOD_FX[pet.mood];
  const overlay = evening
    ? ' overlay--evening'
    : pet.slot === 'afternoon'
      ? ' overlay--afternoon'
      : '';
  // 동작 길이는 petMotion.ts 한 곳에서 정하고 CSS 변수로 넘긴다
  const animStyle = anim
    ? ({
        '--anim-ms': `${PET_ANIM_MS[anim.kind]}ms`,
        '--anim-delay': `${PET_REACTION_DELAY_MS}ms`,
      } as React.CSSProperties)
    : undefined;

  return (
    <>
      <RoomBack />
      <button
        ref={petRef}
        type="button"
        className="pet"
        data-m={pet.mood}
        data-a={anim?.kind}
        aria-label={`${pet.name} 쓰다듬기`}
        onClick={onTouch}
      >
        <span className="pet__inner" style={animStyle}>
          <PetFigure color={pet.color} faceUrl={faceUrl} />
        </span>
      </button>
      <RoomFront />
      <div className={`overlay${overlay}`} />
      <div ref={fxRef} className={`fx${fx ? ' on' : ''}`} aria-hidden="true">
        {fx}
      </div>
    </>
  );
}
