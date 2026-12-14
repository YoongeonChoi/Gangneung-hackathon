export type StatKey = 'hunger' | 'happiness' | 'cleanliness' | 'friendship';
export type Mood = 'happy' | 'angry' | 'annoyed' | 'broken';
export type Stage = 'infant' | 'growing' | 'mature' | 'senior';
export type Slot = 'morning' | 'afternoon';
export type ActionType = 'feed' | 'snack' | 'play' | 'wash' | 'sleep' | 'alone';
export type ColorTier = 'common' | 'uncommon' | 'rare' | 'legendary';
export type PetStatus = 'alive' | 'breaking' | 'released' | 'left';

export interface PetColor {
  tier: ColorTier;
  value: string;
}

export interface Pet {
  id: string;
  name: string;
  createdAt: number;
  color: PetColor;
  stats: Record<StatKey, number>;
  stamina: number;
  mood: Mood;
  annoyedStreak: number;
  brokenSettlements: number;
  day: number;
  slot: Slot;
  stage: Stage;
  status: PetStatus;
  skipNextSlot: boolean;
  settlementPending: boolean;
  hasVoice: boolean;
}

export type ErrorCode =
  | 'BAD_MESSAGE'
  | 'UNAUTHORIZED'
  | 'WRONG_SLOT'
  | 'NOT_ENOUGH_STAMINA'
  | 'PET_NOT_ACTIVE'
  | 'SETTLEMENT_PENDING'
  | 'INTERNAL';
