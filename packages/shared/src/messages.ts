import { z } from 'zod';
import { BALANCE } from './balance.js';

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
      .max(BALANCE.petName.maxLength, `이름은 ${BALANCE.petName.maxLength}자 이하로 입력해 주세요.`),
  );

export const createPetFieldsSchema = z.object({
  name: petNameSchema,
  consent: z.literal('true', {
    errorMap: () => ({ message: '사진 사용 동의가 필요합니다.' }),
  }),
});
