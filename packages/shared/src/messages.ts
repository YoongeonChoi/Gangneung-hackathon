import { z } from 'zod';
import { BALANCE } from './balance.js';
import type {
  AckSettlementMessage,
  ActMessage,
  ActionResultMessage,
  AudioSettings,
  ClientMessage,
  DebugMessage,
  EndingMessage,
  EndingSummary,
  ErrorCode,
  ErrorMessage,
  HelloMessage,
  Pet,
  PetCredentials,
  SeniorChoiceMessage,
  SeniorPromptMessage,
  ServerMessage,
  SettlementMessage,
  StateMessage,
} from './types.js';

export const petNameSchema = z
  .string({
    required_error: '이름을 입력해 주세요.',
    invalid_type_error: '이름은 문자열이어야 합니다.',
  })
  .transform((v) => v.trim())
  .pipe(
    z
      .string()
      .min(BALANCE.petName.minLength, '이름을 입력해 주세요.')
      .max(
        BALANCE.petName.maxLength,
        `이름은 ${BALANCE.petName.maxLength}자 이하로 입력해 주세요.`,
      ),
  );

export const createPetFieldsSchema = z.object({
  name: petNameSchema,
  consent: z.literal('true', {
    errorMap: () => ({ message: '사진 사용 동의가 필요합니다.' }),
  }),
});

// ── 공용 값 ──

/** 행동 목록. `.options`의 순서가 동률 판정 등에서 쓰는 기준 순서다 */
export const actionTypeSchema = z.enum(['feed', 'snack', 'play', 'wash', 'sleep', 'alone']);

export const seniorChoiceSchema = z.enum(['release', 'continue']);

export const statKeySchema = z.enum(['hunger', 'happiness', 'cleanliness', 'friendship']);
export const moodSchema = z.enum(['happy', 'angry', 'annoyed', 'broken']);
export const stageSchema = z.enum(['infant', 'growing', 'mature', 'senior']);
export const slotSchema = z.enum(['morning', 'afternoon']);
export const colorTierSchema = z.enum(['common', 'uncommon', 'rare', 'legendary']);
export const petStatusSchema = z.enum(['alive', 'breaking', 'released', 'left']);

export const penaltyEventIdSchema = z.enum([
  'spillBowl',
  'mudRoll',
  'chewFurniture',
  'cryAllNight',
  'escapePen',
]);
export const growthEventIdSchema = z.enum([
  'contestWin',
  'snackStash',
  'sunNap',
  'lapSleep',
  'cold',
  'shedding',
  'catFight',
  'lost',
]);
export const eventIdSchema = z.union([penaltyEventIdSchema, growthEventIdSchema]);

export const errorCodeSchema = z.enum([
  'BAD_MESSAGE',
  'UNAUTHORIZED',
  'PET_NOT_FOUND',
  'WRONG_SLOT',
  'NOT_ENOUGH_STAMINA',
  'PET_NOT_ACTIVE',
  'SETTLEMENT_PENDING',
  'SENIOR_CHOICE_PENDING',
  'INTERNAL',
]) satisfies z.ZodType<ErrorCode>;

/** 오류 코드별 기본 문구. 서버 error.message와 화면 토스트가 같은 문구를 쓴다 */
export const ERROR_MESSAGES: Record<ErrorCode, string> = {
  BAD_MESSAGE: '요청 형식이 올바르지 않아요',
  UNAUTHORIZED: '접속 정보가 맞지 않아요',
  PET_NOT_FOUND: '펫을 찾을 수 없어요',
  WRONG_SLOT: '오전에만 할 수 있어요',
  NOT_ENOUGH_STAMINA: '체력이 부족해요',
  PET_NOT_ACTIVE: '이미 끝난 펫이에요',
  SETTLEMENT_PENDING: '정산을 먼저 확인해 주세요',
  SENIOR_CHOICE_PENDING: '노년기 선택을 먼저 해 주세요',
  INTERNAL: '서버에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요',
};

/**
 * 받으면 연결이 끝나는 오류 (ARCHITECTURE 5장). 서버는 이 오류를 보낸 뒤 연결을 닫고,
 * 클라이언트는 다시 연결하지 않는다
 */
export const CONNECTION_ENDING_ERROR_CODES = [
  'UNAUTHORIZED',
  'PET_NOT_FOUND',
] as const satisfies readonly ErrorCode[];
export type ConnectionEndingErrorCode = (typeof CONNECTION_ENDING_ERROR_CODES)[number];

export function isConnectionEndingError(code: ErrorCode): code is ConnectionEndingErrorCode {
  return (CONNECTION_ENDING_ERROR_CODES as readonly ErrorCode[]).includes(code);
}

const statValueSchema = z.number().int().min(BALANCE.statRange.min).max(BALANCE.statRange.max);
const deltaValueSchema = z.number().int();

export const petSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  createdAt: z.number(),
  color: z.object({ tier: colorTierSchema, value: z.string().min(1) }),
  stats: z.object({
    hunger: statValueSchema,
    happiness: statValueSchema,
    cleanliness: statValueSchema,
    friendship: statValueSchema,
  }),
  stamina: statValueSchema,
  mood: moodSchema,
  annoyedStreak: z.number().int().nonnegative(),
  brokenSettlements: z.number().int().nonnegative(),
  day: z.number().int().positive(),
  slot: slotSchema,
  stage: stageSchema,
  status: petStatusSchema,
  skipNextSlot: z.boolean(),
  settlementPending: z.boolean(),
  seniorPromptPending: z.boolean(),
  hasVoice: z.boolean(),
}) satisfies z.ZodType<Pet>;

// ── 클라이언트 → 서버 ──

export const helloMessageSchema = z.object({
  type: z.literal('hello'),
  token: z.string().min(1),
}) satisfies z.ZodType<HelloMessage>;

export const actMessageSchema = z.object({
  type: z.literal('act'),
  action: actionTypeSchema,
  requestId: z.string().uuid(),
}) satisfies z.ZodType<ActMessage>;

export const ackSettlementMessageSchema = z.object({
  type: z.literal('ackSettlement'),
  day: z.number().int().positive(),
}) satisfies z.ZodType<AckSettlementMessage>;

export const seniorChoiceMessageSchema = z.object({
  type: z.literal('seniorChoice'),
  choice: seniorChoiceSchema,
}) satisfies z.ZodType<SeniorChoiceMessage>;

export const debugMessageSchema = z.discriminatedUnion('cmd', [
  z.object({
    type: z.literal('debug'),
    cmd: z.literal('skipDays'),
    arg: z.number().int().min(1).max(BALANCE.debug.maxSkipDays),
  }),
  z.object({ type: z.literal('debug'), cmd: z.literal('setMood'), arg: moodSchema }),
  z.object({ type: z.literal('debug'), cmd: z.literal('forceEvent'), arg: eventIdSchema }),
]) satisfies z.ZodType<DebugMessage>;

/** 서버가 받는 모든 메시지. debug는 cmd로 다시 나뉘어 z.union을 쓴다 */
export const clientMessageSchema = z.union([
  helloMessageSchema,
  actMessageSchema,
  ackSettlementMessageSchema,
  seniorChoiceMessageSchema,
  debugMessageSchema,
]) satisfies z.ZodType<ClientMessage>;

// ── 서버 → 클라이언트 ──

export const stateMessageSchema = z.object({
  type: z.literal('state'),
  pet: petSchema,
}) satisfies z.ZodType<StateMessage>;

export const statDeltaSchema = z.object({
  hunger: deltaValueSchema.optional(),
  happiness: deltaValueSchema.optional(),
  cleanliness: deltaValueSchema.optional(),
  friendship: deltaValueSchema.optional(),
  stamina: deltaValueSchema.optional(),
});

export const actionResultMessageSchema = z.object({
  type: z.literal('actionResult'),
  requestId: z.string().uuid(),
  action: actionTypeSchema,
  refused: z.boolean(),
  skipped: z.boolean().optional(),
  deltas: statDeltaSchema,
  penaltyEvent: penaltyEventIdSchema.optional(),
  pet: petSchema,
}) satisfies z.ZodType<ActionResultMessage>;

export const settlementMessageSchema = z.object({
  type: z.literal('settlement'),
  day: z.number().int().positive(),
  before: petSchema,
  after: petSchema,
  events: z.array(growthEventIdSchema),
  moodChanged: z.boolean(),
  stageChanged: stageSchema.optional(),
}) satisfies z.ZodType<SettlementMessage>;

export const seniorPromptMessageSchema = z.object({
  type: z.literal('seniorPrompt'),
}) satisfies z.ZodType<SeniorPromptMessage>;

export const endingSummarySchema = z.object({
  days: z.number().int().nonnegative(),
  friendship: z.number().int().min(BALANCE.statRange.min).max(BALANCE.statRange.max),
  topAction: actionTypeSchema.nullable(),
}) satisfies z.ZodType<EndingSummary>;

export const endingMessageSchema = z.object({
  type: z.literal('ending'),
  kind: z.enum(['released', 'left']),
  summary: endingSummarySchema,
}) satisfies z.ZodType<EndingMessage>;

export const errorMessageSchema = z.object({
  type: z.literal('error'),
  code: errorCodeSchema,
  message: z.string(),
  requestId: z.string().optional(),
}) satisfies z.ZodType<ErrorMessage>;

export const serverMessageSchema = z.discriminatedUnion('type', [
  stateMessageSchema,
  actionResultMessageSchema,
  settlementMessageSchema,
  seniorPromptMessageSchema,
  endingMessageSchema,
  errorMessageSchema,
]) satisfies z.ZodType<ServerMessage>;

/** 하트비트 문자열. JSON이 아니며 서버가 setWebSocketAutoResponse로 바로 답한다 */
export const HEARTBEAT_PING = 'ping';
export const HEARTBEAT_PONG = 'pong';

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    return undefined;
  }
}

/** 받은 문자열을 클라이언트 메시지로 읽는다. JSON이 아니거나 형식이 틀리면 null */
export function parseClientMessage(raw: string): ClientMessage | null {
  const parsed = clientMessageSchema.safeParse(parseJson(raw));
  return parsed.success ? parsed.data : null;
}

/** 받은 문자열을 서버 메시지로 읽는다. JSON이 아니거나 형식이 틀리면 null */
export function parseServerMessage(raw: string): ServerMessage | null {
  const parsed = serverMessageSchema.safeParse(parseJson(raw));
  return parsed.success ? parsed.data : null;
}

// ── localStorage ──

const volumeSchema = z.number().min(0).max(1);

export const audioSettingsSchema = z.object({
  muted: z.boolean(),
  master: volumeSchema,
  bgm: volumeSchema,
  sfx: volumeSchema,
}) satisfies z.ZodType<AudioSettings>;

export const petCredentialsSchema = z.object({
  petId: z.string().uuid(),
  token: z.string().min(1),
}) satisfies z.ZodType<PetCredentials>;
