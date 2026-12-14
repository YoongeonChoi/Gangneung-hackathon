import type { ColorTier } from './types.js';

export const BALANCE = {
  petName: {
    minLength: 1,
    maxLength: 10,
  },
  upload: {
    rawImageMaxBytes: 10 * 1024 * 1024, // 10MB
    rawImageAllowedMimes: [
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/heic',
      'image/heif',
    ] as const,
    faceOutputSize: 256,
    faceQualityStart: 0.9,
    faceQualityMin: 0.4,
    faceQualityStep: 0.1,
    faceCropPaddingRatio: 0.25,
    faceMaxBytes: 200 * 1024, // 200KB
    faceAllowedMimes: ['image/webp', 'image/jpeg'] as const,
    voiceMaxBytes: 1024 * 1024, // 1MB
    voiceMaxDurationSec: 5,
    voiceAllowedMimes: [
      'audio/mpeg',
      'audio/mp3',
      'audio/mp4',
      'audio/m4a',
      'audio/x-m4a',
      'audio/wav',
      'audio/wave',
      'audio/x-wav',
      'audio/ogg',
      'audio/webm',
    ] as const,
    requestMaxBytes: 1.5 * 1024 * 1024, // 1.5MB
  },
  initialStats: {
    hunger: [50, 80] as const,
    happiness: [50, 80] as const,
    cleanliness: [50, 80] as const,
    friendship: [10, 40] as const,
    stamina: 100,
  },
  colorTiers: [
    { tier: 'common' as ColorTier, weight: 70, values: ['#F5E6CC', '#A89F91', '#F7C6D0', '#A8D8EA'] },
    { tier: 'uncommon' as ColorTier, weight: 22, values: ['#A8E6CF', '#C9B6E4', '#F9C5A7'] },
    { tier: 'rare' as ColorTier, weight: 7, values: ['#2B2B2B', '#FFFFFF'] },
    { tier: 'legendary' as ColorTier, weight: 1, values: ['rainbow', 'gold'] },
  ] as const,
  moodWeights: {
    hunger: 0.35,
    happiness: 0.3,
    cleanliness: 0.2,
    friendship: 0.15,
  },
  mood: {
    happyMin: 60,
    annoyedBelow: 40,
    // TODO(A): GAME_RULES 10장 "결정 필요" — 멘헤라 후 떠날 때까지 정산 수 (임시 3회)
    leaveAfterBrokenSettlements: 3,
  },
  stages: {
    infantUntil: 20,
    growingUntil: 60,
    matureUntil: 90,
  },
  // TODO(A): GAME_RULES 10장 "결정 필요" — 노년기 선택지 주기 (임시 20일)
  seniorPromptEvery: 20,
  statRange: {
    min: 0,
    max: 100,
  },
} as const;
