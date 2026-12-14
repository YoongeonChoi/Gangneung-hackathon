import { z } from 'zod';
import { BALANCE } from './balance.js';
import type {
  AudioSettings,
  EndingMessage,
  EndingSummary,
  PetCredentials,
  SeniorChoiceMessage,
  SeniorPromptMessage,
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

// ── 엔딩·노년기 메시지 ──

/** 행동 목록. `.options`의 순서가 동률 판정 등에서 쓰는 기준 순서다 */
export const actionTypeSchema = z.enum(['feed', 'snack', 'play', 'wash', 'sleep', 'alone']);

export const seniorChoiceSchema = z.enum(['release', 'continue']);

export const seniorChoiceMessageSchema = z.object({
  type: z.literal('seniorChoice'),
  choice: seniorChoiceSchema,
}) satisfies z.ZodType<SeniorChoiceMessage>;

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
