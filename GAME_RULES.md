# GAME_RULES.md — 게임 규칙과 밸런스 수치

이 문서와 `packages/shared/src/balance.ts`가 게임 규칙의 기준입니다. 둘이 다르면 **버그**이며, 수치를 바꾸는 PR은 두 곳을 함께 고칩니다.
모든 수치는 해커톤용 초안입니다.

## 1. 시간

- 하루 = **오전 일과 1회 + 오후 일과 1회**(턴 기반, 확정). 실제 시간은 흐르지 않는다.
- 행동이 거부되어도 그 일과는 사용한 것으로 처리한다(확정).
- 오후 일과가 끝나면 정산 → 다음 날 오전으로 넘어간다.
- `day`는 1부터 시작한다.

## 2. 캐릭터 생성

| 입력 | 필수 | 형식·제한 | 없을 때 |
| --- | --- | --- | --- |
| 이름 | 필수 | 1~10자, 앞뒤 공백 제거 | 진행 불가 |
| 사진 | 필수 | JPG·PNG·WebP, 원본 10MB 이하 → 클라이언트에서 256×256 WebP로 가공 | 진행 불가 |
| 울음소리 | 선택 | MP3·M4A·WAV·OGG, 5초·1MB 이하 | 게임 기본 울음소리 |
| 사진 사용 동의 체크 | 필수 | 체크박스 | 진행 불가 |

### 2.1 랜덤 색 (능력 효과 없음, 서버 추첨)

| 등급 `ColorTier` | 확률 | 색 | 값 (`BALANCE.colorTiers`, 메인페이지와 같음) |
| --- | --- | --- | --- |
| `common` | 70% | 크림, 회갈색, 연분홍, 하늘색 | `#F5E6CC` `#C9B8A6` `#FFD3DC` `#BFE3FF` |
| `uncommon` | 22% | 민트, 라벤더, 살구 | `#BDEBD0` `#D6C8F5` `#FFCBA8` |
| `rare` | 7% | 먹색, 알비노 흰색 | `#5A4F4A` `#FFFFFF` |
| `legendary` | 1% | 무지개, 황금 | `rainbow` `gold` (화면에서 그라데이션) |

### 2.2 초기 능력치 (서버 추첨, 균등 분포 정수)

| 스탯 | 범위 |
| --- | --- |
| `hunger` | 50~80 |
| `happiness` | 50~80 |
| `cleanliness` | 50~80 |
| `friendship` | 10~40 |
| `stamina` | 100 (고정) |

## 3. 스탯

모든 스탯은 0~100 정수이며 계산 후 항상 clamp 한다.

| 스탯 | 의미 | 하루 감소 (정산) | 기분 가중치 |
| --- | --- | --- | --- |
| `hunger` | 배부른 정도 (높을수록 배부름) | -20 | 0.35 |
| `happiness` | 행복도 | -8 | 0.30 |
| `cleanliness` | 청결 | -8 | 0.20 |
| `friendship` | 우정도 | 0 (일과로만 변함) | 0.15 |
| `stamina` | 체력 (독립) | 0 (재우기로만 회복) | 기분에 미반영 |

## 4. 일과(행동)

| 행동 | 코드 | 가능 시간 | 체력 | hunger | happiness | cleanliness | friendship |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 밥주기 | `feed` | 오전·오후 | -5 | +30 | | | +3 |
| 간식주기 | `snack` | 오전·오후 | -5 | | +15 | | +5 |
| 놀아주기 | `play` | 오전·오후 | -20 | | | | +8 |
| 씻기기 | `wash` | 오전·오후 | -35 | | +0~10 (랜덤) | =100 | -5 |
| 재우기 | `sleep` | **오전만** | +60 (최대 100) | | | | |
| 혼자두기 | `alone` | 오전·오후 | 0 | | +25 | | |

검증 순서 (서버):
1. 펫 상태 검사 (`getActBlocker`): `alive`가 아니면 → `PET_NOT_ACTIVE` / 정산 확인 전이면 → `SETTLEMENT_PENDING` / 노년기 선택 전이면 → `SENIOR_CHOICE_PENDING`. 멘헤라도 `alive`이므로 여기서 막지 않는다.
2. `skipNextSlot`이 true면 → 이번 일과는 자동 소모, 플래그 해제
3. 시간 조건 위반 → `WRONG_SLOT`
4. 체력 부족 (`stamina < 비용`) → `NOT_ENOUGH_STAMINA` (일과 소모 안 함)
5. 거부 추첨 (5장) → 거부면 일과 소모, 체력 소모 없음
6. 효과 적용 → 기분 재계산 → 짜증이면 불이익 이벤트 추첨
7. 오전이었다면 오후로, 오후였다면 정산 실행

구현: `applyAction(pet, action, rng)`(`packages/shared/src/engine.ts`). 오류면 펫을 바꾸지 않고 코드만 돌려준다. 2단계 자동 소모는 `refused: true, skipped: true`로 알리며 난수를 쓰지 않는다. 오후 일과면 `needsSettlement: true`를 돌려주고, 서버가 이어서 `settleDay`를 부른다.

난수 사용 순서 (같은 시드 = 같은 결과): 거부 추첨 1회 → 씻기기면 행복 증가량 1회 → 행동 뒤 짜증이면 불이익 발생 1회 → 발생하면 이벤트 고르기 1회. 정산은 발달기·성숙기일 때만 성장 이벤트 발생 1회 → 발생하면 좋음/나쁨 1회 → 이벤트 고르기 1회.

## 5. 기분

```
moodScore = 0.35*hunger + 0.30*happiness + 0.20*cleanliness + 0.15*friendship
```

| 기분 `Mood` | 조건 | 거부 확률 | 불이익 이벤트 |
| --- | --- | --- | --- |
| 행복 `happy` | score ≥ 60 | 0% | 없음 |
| 분노 `angry` | 40 ≤ score < 60 | 25% | 없음 |
| 짜증 `annoyed` | score < 40 | 50% | 일과마다 30% |
| 멘헤라 `broken` | 정산 시 짜증 3회 연속 | 100% | (연출만) |

- 기분은 행동 직후와 정산 때 다시 계산한다.
- 불이익 이벤트는 **받아들인 일과**에서 효과를 적용한 뒤 기분이 짜증일 때만 추첨한다. 거부된 일과와 자동 소모된 일과에서는 추첨하지 않는다(4장 검증 순서, 메인페이지 프로토타입과 같음).
- `annoyedStreak`: 정산 시점에 짜증이면 +1, 아니면 0. 3이 되면 `broken`.
- `broken`은 되돌릴 수 없다. 스탯이 올라도 유지된다.
- `broken` 진입 후 정산 3회가 지나면 `status = 'left'` → 떠남 엔딩. `broken`에 들어간 정산은 세지 않고, 그 뒤 정산마다 `brokenSettlements`를 1 올려 3이 되는 정산에서 떠난다(`advanceBrokenSettlement`).
- 멘헤라 동안에도 `status`는 `alive`다. 행동은 받되 100% 거부되고, 날은 계속 넘어간다. `PetStatus`의 `'breaking'`은 쓰지 않는다.
- 화면에는 점수를 숨기고, `annoyedStreak == 2`면 경고 문구를 보여준다.

### 5.1 짜증 불이익 이벤트 (균등 추첨)

| id | 이름 | 효과 |
| --- | --- | --- |
| `spillBowl` | 밥그릇 엎기 | hunger -15 |
| `mudRoll` | 진흙 밭에서 뒹굴기 | cleanliness -25 |
| `chewFurniture` | 가구 물어뜯기 | happiness -10, friendship -5 |
| `cryAllNight` | 밤새 울기 | stamina -20 |
| `escapePen` | 우리 탈출 소동 | 다음 일과 1회 사용 불가 (`skipNextSlot = true`) |

## 6. 정산 순서 (오후 일과 직후)

1. 하루 감소 적용 (3장 표)
2. 성장 단계 랜덤 이벤트 추첨 (7.1)
3. 이미 `broken`이면 `broken` 경과 정산 수 +1, 기준에 닿으면 `status = 'left'` (`advanceBrokenSettlement`) / 아니면 기분 재계산, `annoyedStreak` 갱신, `broken` 판정. 경과 처리를 판정보다 먼저 해야 진입한 정산이 세어지지 않는다.
4. `day += 1`, 성장 단계 전환 확인
5. 노년기 선택지 시점이면 `seniorPromptPending = true` (`markSeniorPromptIfDue`, 방금 끝난 날 = `day - 1` 기준)
6. `slot = 'morning'`
7. `daily_log` 저장 → `settlement` 메시지 전송 → 5에서 선택 대기가 새로 켜졌으면 `seniorPrompt`, 3에서 떠났으면 `ending { kind: 'left' }` 전송

- 1~6단계는 `settleDay(pet, rng)`가, 7단계는 서버가 한다. 떠나는 정산도 4~6단계를 모두 거친다(그래서 엔딩 요약 `days = day - 1`).
- 정산 뒤 `settlementPending = true`. 클라이언트가 정산 창에서 "다음 날로"를 눌러 `ackSettlement`를 보내야 다음 행동을 받는다.
- `skipNextSlot`은 정산이 건드리지 않는다. 오후에 우리 탈출 소동이 나면 다음 날 오전 일과가 자동 소모된다.

## 7. 성장 단계

| 단계 `Stage` | 기간 (day) | 랜덤 이벤트 |
| --- | --- | --- |
| 수유기 `infant` | 1~20 | 없음 |
| 발달기 `growing` | 21~60 | 정산마다 15% |
| 성숙기 `mature` | 61~90 | 정산마다 15% |
| 노년기 `senior` | 91~ | 없음. 노년기 20일째, 40일째…마다 선택지 |

- 노년기 선택지: 노년기 20일째(day 110)를 마친 정산에서 선택 대기를 켜고, 다음 날 오전에 모달을 띄운다. 40일째(day 130), 60일째…도 같다.
- 선택 전에는 행동을 받지 않는다(`SENIOR_CHOICE_PENDING`). 재접속하면 `pet.seniorPromptPending`을 보고 모달을 다시 띄운다.
- `release`(방생) → `status = 'released'`, 방생 엔딩 / `continue` → 20일 뒤 다시 질문.

### 7.1 발달기·성숙기 랜덤 이벤트 (좋음 50% : 나쁨 50%, 그 안에서 균등)

| 구분 | id | 이름 | 효과 |
| --- | --- | --- | --- |
| 좋음 | `contestWin` | 동네 뚱보 대회 우승 | happiness +30, friendship +10 |
| 좋음 | `snackStash` | 숨겨둔 간식 창고 발견 | hunger +40 |
| 좋음 | `sunNap` | 햇볕 낮잠 | stamina +40 |
| 좋음 | `lapSleep` | 주인 품에서 잠듦 | friendship +15 |
| 나쁨 | `cold` | 감기 | stamina -40 |
| 나쁨 | `shedding` | 털갈이 시즌 | cleanliness -40 |
| 나쁨 | `catFight` | 옆집 고양이와 싸움 | happiness -30 |
| 나쁨 | `lost` | 우리 탈출 후 길 잃음 | friendship -15, hunger -20 |

## 8. 엔딩

| 엔딩 | 조건 | 연출 |
| --- | --- | --- |
| 떠남 `left` | `broken` 후 정산 3회 | 망가지는 모습 → 울타리 넘어 화면 밖으로 → 떠난 편지 |
| 방생 `released` | 노년기 선택지에서 방생 | 들판으로 걸어감 → 추억 카드(함께한 일수, 최종 우정도, 가장 많이 한 행동) |

### 8.1 엔딩 요약 (`ending.summary`, `buildEndingSummary`)

| 항목 | 계산 |
| --- | --- |
| 함께한 일수 `days` | 정산을 마친 날 수. 엔딩은 항상 정산 직후 오전에 일어나므로 엔딩 시점 `day - 1` |
| 최종 우정도 `friendship` | 엔딩 시점 `stats.friendship` |
| 가장 많이 한 행동 `topAction` | 거부되지 않은 행동 중 횟수가 가장 많은 것. 동률이면 `feed → snack → play → wash → sleep → alone` 순서가 앞선 것. 한 번도 없으면 `null` |

### 8.2 새로 키우기

엔딩 후 같은 브라우저에서 새 캐릭터를 만들 수 있다. "새로 키우기"를 누르면 확인을 받은 뒤 `DELETE /pets/:id`로 서버의 펫·사진·울음소리·기록을 지우고, `localStorage['go:pet']`을 비운 뒤 생성 화면으로 간다.

## 9. balance.ts 기준 형태

실제 `packages/shared/src/balance.ts`의 규칙 부분이다(사진·음원 업로드 제한은 생략). 키 이름은 코드가 기준이다.

```ts
export const BALANCE = {
  initialStats: {
    hunger: [50, 80], happiness: [50, 80], cleanliness: [50, 80], friendship: [10, 40],
    stamina: 100,
  },
  colorTiers: [
    { tier: 'common', weight: 70, values: ['#F5E6CC', '#C9B8A6', '#FFD3DC', '#BFE3FF'] },
    { tier: 'uncommon', weight: 22, values: ['#BDEBD0', '#D6C8F5', '#FFCBA8'] },
    { tier: 'rare', weight: 7, values: ['#5A4F4A', '#FFFFFF'] },
    { tier: 'legendary', weight: 1, values: ['rainbow', 'gold'] },
  ],
  moodWeights: { hunger: 0.35, happiness: 0.3, cleanliness: 0.2, friendship: 0.15 },
  dailyDecay: { hunger: 20, happiness: 8, cleanliness: 8, friendship: 0 },
  actions: {
    feed:  { slots: ['morning', 'afternoon'], stamina: -5,  delta: { hunger: 30, friendship: 3 } },
    snack: { slots: ['morning', 'afternoon'], stamina: -5,  delta: { happiness: 15, friendship: 5 } },
    play:  { slots: ['morning', 'afternoon'], stamina: -20, delta: { friendship: 8 } },
    wash:  { slots: ['morning', 'afternoon'], stamina: -35, delta: { friendship: -5 },
             setCleanliness: 100, happinessRandom: [0, 10] },
    sleep: { slots: ['morning'],              stamina: 60,  delta: {} },
    alone: { slots: ['morning', 'afternoon'], stamina: 0,   delta: { happiness: 25 } },
  },
  mood: {
    happyMin: 60,
    annoyedBelow: 40,
    refuseChance: { happy: 0, angry: 0.25, annoyed: 0.5, broken: 1 },
    annoyedPenaltyChance: 0.3,
    brokenAfterAnnoyedSettlements: 3,
    leaveAfterBrokenSettlements: 3,
  },
  penaltyEvents: {
    spillBowl: { hunger: -15 }, mudRoll: { cleanliness: -25 },
    chewFurniture: { happiness: -10, friendship: -5 }, cryAllNight: { stamina: -20 },
    escapePen: { skipNextSlot: true },
  },
  growthEventChance: 0.15,
  growthEventGoodChance: 0.5,
  growthEvents: {
    good: { contestWin: { happiness: 30, friendship: 10 }, snackStash: { hunger: 40 },
            sunNap: { stamina: 40 }, lapSleep: { friendship: 15 } },
    bad:  { cold: { stamina: -40 }, shedding: { cleanliness: -40 },
            catFight: { happiness: -30 }, lost: { friendship: -15, hunger: -20 } },
  },
  stages: { infantUntil: 20, growingUntil: 60, matureUntil: 90 },
  seniorPromptEvery: 20,
  statRange: { min: 0, max: 100 },
} as const;
```

## 10. 결정 필요 (해커톤 첫날 확정)

**확정 (2026-12-13)**
- 하루는 실제 시간이 아니라 턴 기준: 행동 2회(오전·오후) 후 일과가 끝나면 다음 날로 넘어간다.
- 행동이 거부되어도 그 일과는 사용한 것으로 본다. 체력은 쓰지 않는다.

**확정 (2026-12-14)**
- 멘헤라 동안에도 `status`는 `alive`로 둔다. `'breaking'`은 쓰지 않는다.
- 노년기 선택 전에는 행동을 막는다(`SENIOR_CHOICE_PENDING`). 선택 대기는 `Pet.seniorPromptPending`에 저장한다.
- 엔딩 후 "새로 키우기"는 서버 데이터를 지운다(`DELETE /pets/:id`).

**아직 결정 필요**

| 질문 | 임시 결정 |
| --- | --- |
| 멘헤라 후 떠날 때까지 | 정산 3회 |
| 혼자두기 체력 비용 | 0 |
| 우정도의 추가 효과 | 기분 가중치만 |
| 노년기 선택지 주기 | 20일마다 |

확정되면 이 표에서 지우고 본문에 반영한다.
