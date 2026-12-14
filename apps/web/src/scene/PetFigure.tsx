import React, { useState } from 'react';
import type { PetColor } from '@grooming/shared';
import { RAINBOW_TOKENS } from './ending/palette.js';
import {
  PET_ARMS,
  PET_BODY,
  PET_FACE,
  PET_HEAD,
  PET_LEGS,
  PET_SHADOW,
  PET_VIEWBOX,
  type RoundRect,
} from './petShape.js';

export interface PetFigureProps {
  color: PetColor;
  /** 친구 얼굴 사진 주소. 없거나 불러오지 못하면 기본 얼굴 */
  faceUrl: string | null;
}

function Rounded({ shape, fill }: { shape: RoundRect; fill: string }): React.ReactElement {
  return (
    <rect
      x={shape.x}
      y={shape.y}
      width={shape.width}
      height={shape.height}
      rx={shape.r}
      fill={fill}
    />
  );
}

/**
 * 치비 비율 캐릭터 (메인페이지 petSVG, 모양은 petShape.ts).
 * 동작 애니메이션은 .wrap(몸 전체)과 .head(머리)에 CSS로 건다.
 * 장식용이다: 이름은 감싼 버튼이 읽어 준다. 한 화면에 하나만 그린다(그라데이션 id 고정).
 */
export function PetFigure({ color, faceUrl }: PetFigureProps): React.ReactElement {
  const [faceFailed, setFaceFailed] = useState(false);
  const fill =
    color.value === 'rainbow'
      ? 'url(#pet-rainbow)'
      : color.value === 'gold'
        ? 'url(#pet-gold)'
        : color.value;
  const showPhoto = faceUrl !== null && !faceFailed;
  const { cx, cy, r } = PET_HEAD;

  return (
    <svg
      className="pet-figure"
      viewBox={`0 0 ${PET_VIEWBOX.width} ${PET_VIEWBOX.height}`}
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="pet-rainbow">
          {RAINBOW_TOKENS.map((token, i) => (
            <stop
              key={token}
              offset={i / (RAINBOW_TOKENS.length - 1)}
              style={{ stopColor: `var(${token})` }}
            />
          ))}
        </linearGradient>
        <linearGradient id="pet-gold">
          <stop offset="0" style={{ stopColor: 'var(--tint-gold-light)' }} />
          <stop offset="1" style={{ stopColor: 'var(--tint-gold-dark)' }} />
        </linearGradient>
        <clipPath id="pet-face-clip">
          <circle cx={cx} cy={cy} r={r} />
        </clipPath>
      </defs>
      <ellipse
        className="pet-figure__shadow"
        cx={PET_SHADOW.cx}
        cy={PET_SHADOW.cy}
        rx={PET_SHADOW.rx}
        ry={PET_SHADOW.ry}
      />
      <g className="wrap pet-figure__body">
        {PET_LEGS.map((leg) => (
          <Rounded key={leg.x} shape={leg} fill={fill} />
        ))}
        {PET_ARMS.map((d) => (
          <path key={d} d={d} fill={fill} />
        ))}
        <Rounded shape={PET_BODY} fill={fill} />
        <g className="head">
          {showPhoto ? (
            <>
              <image
                href={faceUrl}
                x={cx - r}
                y={cy - r}
                width={r * 2}
                height={r * 2}
                preserveAspectRatio="xMidYMid slice"
                clipPath="url(#pet-face-clip)"
                onError={() => setFaceFailed(true)}
              />
              <circle cx={cx} cy={cy} r={r} fill="none" />
            </>
          ) : (
            <>
              <circle className="pet-figure__face" cx={cx} cy={cy} r={r} />
              {PET_FACE.eyes.map((eye) => (
                <ellipse key={eye.cx} className="pet-figure__eye" {...eye} />
              ))}
              {PET_FACE.glints.map((glint) => (
                <circle key={glint.cx} className="pet-figure__glint" {...glint} />
              ))}
              {PET_FACE.cheeks.map((cheek) => (
                <ellipse key={cheek.cx} className="pet-figure__cheek" {...cheek} />
              ))}
              <path d={PET_FACE.smile} fill="none" />
            </>
          )}
        </g>
      </g>
    </svg>
  );
}
