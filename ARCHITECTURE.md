# ARCHITECTURE.md — 시스템 구조와 통신 규약

## 1. 구성

```
[브라우저]
  React UI · PixiJS 장면 · Howler · MediaPipe/Canvas(얼굴 가공)
     │  HTTPS (HTML/JS/에셋)            │  HTTP POST(업로드) · WebSocket(게임)
     ▼                                   ▼
[Vercel] groomingonline.site      [Cloudflare Worker] api.groomingonline.site
                                         │  petId로 라우팅
                                         ▼
                                  [Durable Object: PetRoom]  (펫 1마리 = 1개)
                                    게임 규칙 실행 · SQLite(상태, 기록, 파일)
```

- **서버 권한 모델:** 클라이언트는 의도만 보내고, 추첨·계산·저장은 PetRoom이 한다.
- **Durable Object 하나 = 펫 하나.** `env.PET_ROOM.idFromName(petId)`로 찾는다. 같은 펫에 대한 요청은 항상 같은 객체로 가므로 동시성 문제가 없다.
- **WebSocket Hibernation API**를 써서, 연결이 한가할 때 객체가 메모리에서 내려가도 연결은 유지된다.
- Supabase나 별도 DB는 쓰지 않는다.

## 2. 기술 스택

| 영역 | 선택 |
| --- | --- |
| 프론트 | Vite, React, TypeScript, Zustand |
| 장면 | PixiJS (스프라이트, tint, 마스크, ColorMatrix 필터), GSAP (컷아웃 트윈) |
| 사운드 | Howler.js |
| 얼굴 처리 | MediaPipe Face Detector (P1), react-easy-crop, Canvas → WebP |
| 서버 | Cloudflare Workers + Durable Objects (SQLite 백엔드), Wrangler |
| 검증 | zod (메시지·본문 스키마, 서버·클라이언트 공용) |
| 테스트 | Vitest, `@cloudflare/vitest-pool-workers` |

## 3. 인증 (로그인 없음)

1. `POST /pets` 성공 시 서버가 `petId`(UUID)와 `token`(32바이트 랜덤, base64url)을 발급
2. 서버는 `token`의 SHA-256 해시만 저장
3. 클라이언트는 `localStorage['go:pet'] = { petId, token }`
4. WebSocket 연결 후 첫 메시지 `hello { token }`이 맞아야 이후 메시지를 받는다. 5초 안에 `hello`가 없으면 연결 종료
5. 브라우저 데이터를 지우면 접근 불가 (복구 코드는 P2)

## 4. HTTP API

Base URL: `https://api.groomingonline.site` (로컬 `http://localhost:8787`)
CORS 허용 Origin: `https://groomingonline.site`, `https://www.groomingonline.site`, `https://*.vercel.app`(미리보기), `http://localhost:5173`

- 목록은 `apps/server/src/cors.ts`의 `DEFAULT_ALLOWED_ORIGINS`. `*`는 호스트 이름 한 칸(점이 없는 영문·숫자·하이픈)에만 맞는다. `https://a.b.vercel.app`, `http://x.vercel.app`, `https://x.vercel.app.evil.example`은 막힌다.
- 서버 환경 변수 `ALLOWED_ORIGINS`(쉼표 구분)를 넣으면 기본 목록 대신 그 목록만 쓴다. 예: 미리보기를 우리 프로젝트로 좁히려면 `https://groomingonline.site,https://www.groomingonline.site,https://<Vercel 프로젝트 이름>-*.vercel.app`.
- WebSocket을 뺀 HTTP 응답에는 허용 여부와 상관없이 `Vary: Origin`을 붙여, 브라우저 캐시가 다른 Origin의 응답을 재사용하지 않게 한다.

| 메서드 | 경로 | 요청 | 응답 |
| --- | --- | --- | --- |
| POST | `/pets` | multipart: `name`, `face`(image/webp ≤200KB), `voice`(audio/* ≤1MB, 선택), `consent=true` | 201 `{ petId, token, pet }` |
| GET | `/pets/:id/face` | - | image/webp, `Cache-Control: public, max-age=31536000, immutable` |
| GET | `/pets/:id/voice` | - | audio/*, 없으면 404 |
| DELETE | `/pets/:id` | 헤더 `Authorization: Bearer <token>` | 204, 펫·파일·기록 전부 삭제 / 401 토큰 없음·불일치 / 404 없는 펫. 열려 있던 연결에는 `PET_NOT_FOUND`를 보내고 닫는다. 엔딩 화면의 "새로 키우기"와 F1(처음부터 다시)이 부른다 |
| GET | `/pets/:id/ws` | `Upgrade: websocket` | 101 / 426 Upgrade 없음 / 404 UUID가 아닌 id / 403 `Origin`이 있는데 허용 목록에 없음. 없는 펫이면 101로 받은 뒤 `PET_NOT_FOUND`를 보내고 바로 닫는다(핸드셰이크 404는 브라우저가 일반 끊김과 구별하지 못해 재연결만 반복한다). Worker는 `idFromName(petId)`로 찾은 PetRoom에 요청을 그대로 넘기고(CORS로 감싸지 않음), PetRoom이 `ctx.acceptWebSocket`으로 받는다 |

## 5. WebSocket 메시지

모든 메시지는 JSON이며 `type`으로 구분한다. 타입은 `packages/shared/src/types.ts`(`ClientMessage`, `ServerMessage`), 스키마는 `packages/shared/src/messages.ts`(zod, `clientMessageSchema`, `serverMessageSchema`). 받는 쪽은 `parseClientMessage` / `parseServerMessage`로 읽고, 실패하면 서버는 `BAD_MESSAGE`를 보내고 클라이언트는 그 메시지를 버린다. 하트비트 `"ping"`/`"pong"`은 JSON이 아닌 문자열이다.

### 클라이언트 → 서버

| type | 페이로드 | 설명 |
| --- | --- | --- |
| `hello` | `{ token }` | 연결 직후 인증 |
| `act` | `{ action: ActionType, requestId: string }` | 행동 요청. `requestId`는 UUID |
| `ackSettlement` | `{ day: number }` | 정산 화면 확인 |
| `seniorChoice` | `{ choice: 'release' \| 'continue' }` | 노년기 선택. 선택 대기 중(`pet.seniorPromptPending`)이 아니면 서버는 오류 없이 `state`를 다시 보낸다 |
| `debug` | `{ cmd: 'skipDays', arg: 1~200 }` / `{ cmd: 'setMood', arg: Mood }` / `{ cmd: 'forceEvent', arg: EventId }` | `DEBUG=true` 환경에서만 처리. 아니면 `BAD_MESSAGE`. `skipDays`는 하루 감소·성장 이벤트 없이 정산을 n번 바로 돌린다(스탯 유지, 기분·멘헤라·떠남·단계·노년기 판정은 그대로, 정산 확인 대기는 켜지 않음, 노년기 선택 시점이나 엔딩에서 멈춤), `setMood`는 기분만 바꾼다(`broken`이면 `annoyedStreak`도 기준값으로), `forceEvent`는 이벤트 효과를 바로 적용한다. 응답은 `state` |

### 서버 → 클라이언트

| type | 페이로드 | 설명 |
| --- | --- | --- |
| `state` | `{ pet: Pet }` | 인증 직후, 재연결 시 전체 상태 |
| `actionResult` | `{ requestId, action, refused: boolean, skipped?: boolean, deltas: Partial<Record<StatKey \| 'stamina', number>>, penaltyEvent?: PenaltyEventId, pet: Pet }` | 행동 결과. `refused`는 행동이 일어나지 않았다는 뜻(기분 거부, 또는 `skipped`). `skipped`는 우리 탈출 소동으로 일과를 자동으로 쉰 경우. `deltas`는 clamp 뒤 실제 변화량이며 불이익 이벤트 효과도 더한다. 오후 행동이면 `pet`은 정산 전 모습이고 바로 뒤에 `settlement`가 온다 |
| `settlement` | `{ day, before: Pet, after: Pet, events: GrowthEventId[], moodChanged: boolean, stageChanged?: Stage }` | 하루 정산. `day`는 정산을 마친 날(`after.day - 1`). `after.settlementPending`은 true이고, 클라이언트가 `ackSettlement { day }`를 보내야 다음 행동을 받는다 |
| `seniorPrompt` | `{}` | 노년기 선택지 표시. 재접속 때는 이 메시지 대신 `state.pet.seniorPromptPending`으로 판단 |
| `ending` | `{ kind: 'released' \| 'left', summary: { days: number, friendship: number, topAction: ActionType \| null } }` | 엔딩. 이미 끝난 펫에 `hello`가 오면 `state` 다음에 다시 보낸다. 요약 계산은 GAME_RULES 8장 |
| `error` | `{ code: ErrorCode, message: string, requestId?: string }` | 오류. `message` 기본 문구는 `ERROR_MESSAGES`(messages.ts)이며 화면 토스트도 같은 문구를 쓴다 |

### 에러 코드

| code | 의미 |
| --- | --- |
| `BAD_MESSAGE` | 스키마 검증 실패 |
| `UNAUTHORIZED` | `hello` 전 메시지, 토큰 불일치 |
| `PET_NOT_FOUND` | 없는 펫에 연결, 연결 중 펫 삭제 |
| `WRONG_SLOT` | 시간 조건 위반 (오후 재우기 등) |
| `NOT_ENOUGH_STAMINA` | 체력 부족 |
| `PET_NOT_ACTIVE` | 엔딩 이후 |
| `SETTLEMENT_PENDING` | 정산 확인 전 행동 요청 |
| `SENIOR_CHOICE_PENDING` | 노년기 선택 전 행동 요청 |
| `INTERNAL` | 서버 오류 |

### 신뢰성 규칙

- **멱등성:** 서버는 `action_log.request_id`를 확인해, 처리한 요청이면 저장된 결과를 다시 보낸다.
- **재연결:** 클라이언트는 끊기면 1s, 2s, 4s … 최대 30s 간격(지터 ±20%)으로 재연결하고, 다시 `hello`를 보낸다. 서버는 `state`로 응답한다. 정산 확인 대기 중이면 `daily_log`로 마지막 `settlement`를 다시 만들어 이어 보내고, 끝난 펫이면 `ending`을 보낸다. 노년기 선택 대기는 `state.pet.seniorPromptPending`으로 복원한다. 단, 연결을 끝내는 오류(`CONNECTION_ENDING_ERROR_CODES`: `UNAUTHORIZED`, `PET_NOT_FOUND`)를 받으면 서버가 연결을 닫고 클라이언트는 다시 연결하지 않는다.
- **멱등 재전송 범위:** `action_log.response`에는 그 요청 때 보낸 메시지 배열(`actionResult`, 오후면 `settlement`와 뒤따른 `seniorPrompt`/`ending`)을 저장하고, 같은 `requestId`가 오면 그대로 다시 보낸다.
- **하트비트:** 클라이언트는 30초마다 `"ping"` 문자열을 보낸다. 서버는 `setWebSocketAutoResponse`로 `"pong"`을 자동 응답한다(객체를 깨우지 않음).
- **순서:** 서버는 SQLite 저장이 끝난 뒤 응답한다. 클라이언트는 응답을 받은 순서대로 처리한다.
- **인증 시간 제한:** 연결 후 5초 안에 `hello`가 오지 않으면 서버가 연결을 닫는다(DO Alarm). `hello` 전에 온 다른 메시지는 `UNAUTHORIZED`.
- **정산 확인:** `ackSettlement`는 대기 중인 정산의 `day`와 같을 때만 대기를 푼다. 대기 중이 아니거나 `day`가 다르면 오류 없이 `state`를 다시 보낸다. 떠난 펫의 마지막 정산도 같은 방식으로 확인하며, 클라이언트는 정산 창을 닫은 뒤 엔딩을 보여준다.

## 6. 데이터 모델

### 6.1 공용 타입 (`packages/shared/src/types.ts`)

```ts
export type StatKey = 'hunger' | 'happiness' | 'cleanliness' | 'friendship';
export type Mood = 'happy' | 'angry' | 'annoyed' | 'broken';
export type Stage = 'infant' | 'growing' | 'mature' | 'senior';
export type Slot = 'morning' | 'afternoon';
export type ActionType = 'feed' | 'snack' | 'play' | 'wash' | 'sleep' | 'alone';
export type ColorTier = 'common' | 'uncommon' | 'rare' | 'legendary';
export type PetStatus = 'alive' | 'breaking' | 'released' | 'left'; // 'breaking'은 쓰지 않음 (GAME_RULES 5장)
export type SeniorChoice = 'release' | 'continue';
export type EndingKind = 'released' | 'left';

export interface Pet {
  id: string;
  name: string;
  createdAt: number;
  color: { tier: ColorTier; value: string }; // '#F5E6CC' | 'rainbow' | 'gold'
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
  seniorPromptPending: boolean; // 노년기 선택 대기 중 (재접속 시 모달 복원)
  hasVoice: boolean;
}

export interface EndingSummary {
  days: number;                  // 함께한 일수 = 정산을 마친 날 수
  friendship: number;            // 엔딩 시점 우정도
  topAction: ActionType | null;  // 거부되지 않은 행동 중 가장 많이 한 것
}
```

- 메시지 인터페이스(5장의 모든 메시지와 `ClientMessage`·`ServerMessage` 합집합)도 `types.ts`에 두고, `messages.ts`의 zod 스키마는 `satisfies z.ZodType<…>`로 같은 모양임을 컴파일 시점에 확인한다.
- 이벤트 id: `PenaltyEventId`(GAME_RULES 5.1), `GoodEventId`·`BadEventId`(7.1), `GrowthEventId = GoodEventId | BadEventId`, `EventId = PenaltyEventId | GrowthEventId`.
- SQLite에 이미 저장된 펫 JSON에 새 필드가 없으면 서버가 읽을 때 기본값(`seniorPromptPending: false`)을 채운다.

### 6.2 PetRoom SQLite

```sql
CREATE TABLE IF NOT EXISTS pet (
  id TEXT PRIMARY KEY,
  token_hash TEXT NOT NULL,
  data TEXT NOT NULL              -- Pet JSON
);
CREATE TABLE IF NOT EXISTS assets (
  kind TEXT PRIMARY KEY,          -- 'face' | 'voice'
  mime TEXT NOT NULL,
  data BLOB NOT NULL
);
CREATE TABLE IF NOT EXISTS daily_log (
  day INTEGER PRIMARY KEY,
  before TEXT NOT NULL,
  after TEXT NOT NULL,
  events TEXT NOT NULL            -- JSON array
);
CREATE TABLE IF NOT EXISTS action_log (
  request_id TEXT PRIMARY KEY,
  day INTEGER NOT NULL,
  slot TEXT NOT NULL,
  action TEXT NOT NULL,
  refused INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  response TEXT NOT NULL          -- actionResult JSON (재전송용). 오후 행동이면 settlement JSON도 함께
);
```

## 7. 환경 변수

| 위치 | 이름 | 예 |
| --- | --- | --- |
| `apps/web/.env.local` | `VITE_API_URL` | `http://localhost:8787` |
| `apps/web/.env.local` | `VITE_DEBUG` | `true` |
| Vercel (Production) | `VITE_API_URL` | `https://api.groomingonline.site` (넣지 않으면 운영 빌드가 이 주소를 쓴다) |
| `apps/server/.dev.vars` | `DEBUG` | `true` |
| `apps/server/wrangler.toml` `[vars]` | `ALLOWED_ORIGINS` | 쉼표 구분 목록. 넣으면 4장의 기본 목록을 대신한다. Cloudflare 대시보드에서 넣은 변수는 다음 `wrangler deploy` 때 지워진다(`keep_vars = true`가 없으면) |

`.env.local`, `.dev.vars`는 커밋하지 않는다. `.env.example`만 커밋한다.

`VITE_API_URL`이 없으면 개발 서버(`pnpm --filter web dev`)는 `http://localhost:8787`을, 운영 빌드(`vite build`)는 `https://api.groomingonline.site`를 쓴다(`apps/web/src/net/petApi.ts`의 `resolveApiBaseUrl`). `.env.local`은 운영 빌드에도 읽히므로, 로컬에서 운영용으로 빌드할 때는 `.env.local`의 `VITE_API_URL`을 지우거나 운영 주소로 바꾼다.

## 8. 배포 설정 핵심

### Cloudflare (`apps/server/wrangler.toml`)

```toml
name = "grooming-server"
main = "src/index.ts"
compatibility_date = "2025-03-01"
routes = [{ pattern = "api.groomingonline.site", custom_domain = true }]

[durable_objects]
bindings = [{ name = "PET_ROOM", class_name = "PetRoom" }]

[[migrations]]
tag = "v1"
new_sqlite_classes = ["PetRoom"]
```

- 배포는 `pnpm --filter server run deploy`(= `wrangler deploy`). `run`을 빼면 pnpm 내장 `deploy`(작업공간 패키지를 폴더로 복사하는 명령)가 돼서 Cloudflare에 아무것도 올라가지 않는다.
- Durable Object 클래스는 `new_sqlite_classes`로 선언해야 SQLite 백엔드를 쓴다.
- `custom_domain = true`로 배포하면 Cloudflare가 `api` 서브도메인 DNS 레코드와 인증서를 자동으로 만든다. 루트와 `www`의 Vercel 레코드는 건드리지 않는다. `groomingonline.site` DNS 영역이 배포하는 Cloudflare 계정에 있어야 한다.
- 영역이 Cloudflare에 없으면 `routes` 줄을 지우고 배포한 뒤, 출력된 `https://grooming-server.<계정 서브도메인>.workers.dev`를 Vercel의 `VITE_API_URL`에 넣는다(CSP에 `*.workers.dev`가 이미 들어 있다).
- 실제 배포에서는 `DEBUG`를 넣지 않는다.

### Vercel (저장소 루트 `vercel.json`)

- 프로젝트의 Root Directory는 비워 둔다(저장소 루트). 이 파일의 `installCommand`(`pnpm install --frozen-lockfile`), `buildCommand`(`pnpm --filter web build`), `outputDirectory`(`apps/web/dist`)가 대시보드의 Build 설정보다 우선한다.
- 루트 `index.html`(메인페이지 데모)은 저장소에만 남고 배포되지 않는다.
- 모든 응답에 보안 헤더를 붙인다: `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`.
- CSP는 스크립트·스타일·글꼴을 같은 출처로만 받는다(인라인 스크립트 금지, 글꼴은 `@fontsource/jua`로 번들). API는 `connect-src`(HTTP·WebSocket), `img-src`(얼굴), `media-src`(울음소리)에 `api.groomingonline.site`와 대체 주소 `*.workers.dev`만 열어 둔다. API 주소를 바꾸면 CSP도 같이 고친다.
- Vercel 미리보기의 의견 남기기 도구(vercel.live)는 CSP에 없어서 미리보기에서 뜨지 않는다.

## 9. 무료 한도 (Cloudflare Workers Free 기준)

| 항목 | 한도 |
| --- | --- |
| Durable Object 요청 (WebSocket 메시지 포함) | 하루 100,000 |
| 계정 전체 저장 용량 | 5GB |
| 객체 하나 저장 용량 | 1GB |

한도를 넘으면 해당 작업이 오류로 실패한다(과금되지 않음). 펫 하나는 약 1MB 이하를 쓴다.
