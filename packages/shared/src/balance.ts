import type { ColorTier } from './types.js';

export const BALANCE = {
  petName: {
    minLength: 1,
    maxLength: 10,
  },
  upload: {
    faceMaxBytes: 200 * 1024, // 200KB (클라이언트 256x256 WebP 가공 후)
    faceAllowedMimes: ['image/webp'] as const,
    voiceMaxBytes: 1024 * 1024, // 1MB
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
  },
  statRange: {
    min: 0,
    max: 100,
  },
} as const;
