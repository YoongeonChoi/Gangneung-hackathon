import { describe, expect, it } from 'vitest';
import {
  audioSettingsSchema,
  endingMessageSchema,
  petCredentialsSchema,
  seniorChoiceMessageSchema,
  seniorPromptMessageSchema,
} from './index.js';

describe('엔딩·노년기 메시지 스키마', () => {
  it('seniorChoice는 release/continue만 받는다', () => {
    expect(
      seniorChoiceMessageSchema.safeParse({ type: 'seniorChoice', choice: 'release' }).success,
    ).toBe(true);
    expect(
      seniorChoiceMessageSchema.safeParse({ type: 'seniorChoice', choice: 'continue' }).success,
    ).toBe(true);
    expect(
      seniorChoiceMessageSchema.safeParse({ type: 'seniorChoice', choice: 'leave' }).success,
    ).toBe(false);
    expect(seniorChoiceMessageSchema.safeParse({ type: 'act', choice: 'release' }).success).toBe(
      false,
    );
  });

  it('seniorPrompt는 빈 페이로드다', () => {
    expect(seniorPromptMessageSchema.safeParse({ type: 'seniorPrompt' }).success).toBe(true);
  });

  it('ending 요약은 topAction이 없을 때 null을 허용하고 범위를 검사한다', () => {
    const ok = endingMessageSchema.safeParse({
      type: 'ending',
      kind: 'released',
      summary: { days: 110, friendship: 72, topAction: 'feed' },
    });
    expect(ok.success).toBe(true);

    expect(
      endingMessageSchema.safeParse({
        type: 'ending',
        kind: 'left',
        summary: { days: 0, friendship: 0, topAction: null },
      }).success,
    ).toBe(true);

    expect(
      endingMessageSchema.safeParse({
        type: 'ending',
        kind: 'alive',
        summary: { days: 1, friendship: 1, topAction: null },
      }).success,
    ).toBe(false);
    expect(
      endingMessageSchema.safeParse({
        type: 'ending',
        kind: 'left',
        summary: { days: -1, friendship: 101, topAction: 'dance' },
      }).success,
    ).toBe(false);
  });

  it('localStorage 접근 정보는 UUID petId와 비어 있지 않은 token이어야 한다', () => {
    expect(
      petCredentialsSchema.safeParse({
        petId: '6f1c2b1e-8a4d-4c1e-9f7a-2d3b4c5d6e7f',
        token: 'abc',
      }).success,
    ).toBe(true);
    expect(petCredentialsSchema.safeParse({ petId: 'nope', token: 'abc' }).success).toBe(false);
    expect(
      petCredentialsSchema.safeParse({ petId: '6f1c2b1e-8a4d-4c1e-9f7a-2d3b4c5d6e7f', token: '' })
        .success,
    ).toBe(false);
  });
});

describe('audioSettingsSchema', () => {
  it('음소거 여부와 0~1 음량 세 개를 받는다', () => {
    expect(
      audioSettingsSchema.safeParse({ muted: false, master: 0.8, bgm: 0.5, sfx: 1 }).success,
    ).toBe(true);
    expect(audioSettingsSchema.safeParse({ muted: true, master: 0, bgm: 0, sfx: 0 }).success).toBe(
      true,
    );
    expect(
      audioSettingsSchema.safeParse({ muted: false, master: 1.2, bgm: 0.5, sfx: 1 }).success,
    ).toBe(false);
    expect(audioSettingsSchema.safeParse({ muted: 'no', master: 1, bgm: 1, sfx: 1 }).success).toBe(
      false,
    );
    expect(audioSettingsSchema.safeParse({ muted: false, master: 1 }).success).toBe(false);
  });
});
