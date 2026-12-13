# CONTRIBUTING.md — 개발 규칙

세 명이 2일 동안 서로의 코드를 건드려도 깨지지 않게 하기 위한 최소 규칙입니다.
Git 관련 규칙은 [docs/GIT_WORKFLOW.md](./docs/GIT_WORKFLOW.md)에 따로 있습니다.

## 1. 환경

| 도구 | 버전·규칙 |
| --- | --- |
| Node.js | LTS (`.nvmrc`에 고정, `nvm use` 또는 `fnm use`) |
| 패키지 매니저 | **pnpm만 사용** (`package-lock.json`, `yarn.lock` 커밋 금지) |
| 에디터 | VS Code + ESLint, Prettier, Error Lens 확장 / 저장 시 자동 포맷 |
| 줄바꿈 | LF (`.gitattributes`에 `* text=auto eol=lf`) |

## 2. TypeScript

- `strict: true`, `noUncheckedIndexedAccess: true`를 켠다.
- `any` 금지. 정말 모를 때는 `unknown` 후 좁히기(narrowing).
- 외부에서 들어오는 데이터(WebSocket 메시지, HTTP 본문, localStorage)는 **zod 스키마로 검증**한 뒤 사용한다. 스키마는 `packages/shared/src/messages.ts`에 둔다.
- 공용 타입은 `packages/shared/src/types.ts`에서만 정의한다. 같은 모양의 타입을 다른 곳에 다시 만들지 않는다.
- `enum` 대신 문자열 리터럴 유니온 + `as const` 객체를 쓴다.

## 3. 이름 규칙

| 대상 | 규칙 | 예 |
| --- | --- | --- |
| 변수·함수 | camelCase | `applyAction`, `annoyedStreak` |
| 타입·React 컴포넌트 | PascalCase | `Pet`, `StatGauge` |
| 상수 객체 | UPPER_SNAKE_CASE | `BALANCE`, `ACTIONS` |
| 파일 (컴포넌트) | PascalCase.tsx | `ActionBar.tsx` |
| 파일 (그 외) | camelCase.ts | `soundManager.ts` |
| 에셋 파일 | kebab-case, 영어 | `body-mature.png`, `sfx-eat.ogg` |
| WebSocket 메시지 `type` | camelCase | `actionResult`, `ackSettlement` |

게임 용어는 아래 영어 이름으로 통일한다(코드·커밋·이슈 모두).

| 한국어 | 코드 이름 |
| --- | --- |
| 배고픔(높을수록 배부름) | `hunger` |
| 행복도 | `happiness` |
| 청결 | `cleanliness` |
| 우정도 | `friendship` |
| 체력 | `stamina` |
| 기분: 행복 / 분노 / 짜증 / 멘헤라 | `happy` / `angry` / `annoyed` / `broken` |
| 수유기 / 발달기 / 성숙기 / 노년기 | `infant` / `growing` / `mature` / `senior` |
| 오전 / 오후 일과 | `morning` / `afternoon` |
| 밥주기 / 간식주기 / 놀아주기 / 씻기기 / 재우기 / 혼자두기 | `feed` / `snack` / `play` / `wash` / `sleep` / `alone` |
| 방생 / 떠남 | `released` / `left` |

## 4. 코드 작성 규칙

### 공통
- 함수는 한 가지 일만. 40줄을 넘으면 나눌 수 있는지 본다.
- 주석은 "무엇"이 아니라 "왜"를 쓴다.
- `TODO`는 `TODO(이름): 내용 #이슈번호` 형식.

### packages/shared (게임 규칙)
- 순수 함수만. 시간과 난수는 인자로 받는다: `applyAction(pet, action, rng)`.
- 입력 객체를 변경하지 않고 새 객체를 반환한다(불변).
- 모든 스탯은 결과 반환 직전에 `clamp(0, 100)`.
- 수치는 `BALANCE`에서만 읽는다.

### apps/server (Durable Object)
- WebSocket은 Hibernation API(`ctx.acceptWebSocket`, `webSocketMessage`)로 받는다.
- 메시지 처리 순서: zod 검증 → 토큰 확인 → `requestId` 중복 확인 → engine 호출 → SQLite 저장 → 응답 전송. 저장이 끝나기 전에 응답하지 않는다.
- 에러는 `{ type: 'error', code, message }`로 보내고, `code`는 `ARCHITECTURE.md`의 목록에 있는 값만 쓴다.

### apps/web
- 서버 상태는 Zustand 스토어에 **서버가 보낸 그대로** 저장한다. 화면용 파생값은 selector로 계산한다.
- PixiJS 객체는 React 상태에 넣지 않는다. 장면은 `scene/` 안에서 명령형으로 관리하고, React는 이벤트(`playAction('feed')`)만 호출한다.
- 애니메이션이 끝난 뒤 게이지를 갱신한다(DESIGN.md 4.3 참고).
- 접근성: 버튼은 `<button>`, 아이콘 버튼은 `aria-label`, 게이지는 숫자도 함께 표시.

## 5. 테스트

| 대상 | 필수 여부 | 방법 |
| --- | --- | --- |
| `packages/shared` engine | **필수** (새 규칙마다 테스트) | Vitest, 시드 고정 rng |
| Durable Object 메시지 처리 | 권장 | Vitest + `@cloudflare/vitest-pool-workers` |
| React 컴포넌트 | 선택 | 해커톤 중에는 수동 확인으로 대체 가능 |

필수 테스트 예:
- 거부 확률: 시드 고정 후 1만 번 돌려 25%±2% 확인
- 정산 순서: 감소 → 이벤트 → 기분 → 날짜 증가
- 짜증 3회 연속 정산 → `broken`, 그 사이 한 번이라도 짜증이 아니면 streak 0
- 재우기는 오후에 `WRONG_SLOT`, 체력 부족 시 `NOT_ENOUGH_STAMINA`

## 6. dev push 전 체크리스트

개발은 `dev`에서 하고, `git pull --rebase origin dev` 후 push합니다. `main`에는 `dev → main` PR로만 반영합니다(자세한 흐름은 GIT_WORKFLOW.md).

- [ ] `git pull --rebase origin dev` 후 `pnpm typecheck && pnpm lint && pnpm test` 통과
- [ ] 수치를 바꿨다면 `docs/GAME_RULES.md` 갱신
- [ ] 메시지·API를 바꿨다면 `docs/ARCHITECTURE.md` 갱신
- [ ] 새 에셋이면 `docs/ASSETS.md`에 출처 기록
- [ ] 비밀값·실제 사진 미포함
- [ ] push 후 Vercel dev 미리보기에서 직접 눌러봄

## 7. 리뷰 기준 (dev → main PR 리뷰어)

리뷰는 **30분 안에** 시작한다(해커톤 중). 아래만 확인하고 사소한 취향은 `nit:`로 남긴다.

1. 절대 규칙(AGENTS.md 4장) 위반이 없는가
2. 미리보기에서 실제로 동작하는가
3. 다른 역할의 코드와 인터페이스(타입, 메시지)가 맞는가
4. 테스트가 규칙을 실제로 검증하는가

코멘트 접두어: `must:` (고쳐야 머지), `should:` (가능하면), `nit:` (선택), `q:` (질문).

## 8. 디버그 메뉴

개발용 디버그 메뉴(날짜 건너뛰기, 기분 강제 변경, 이벤트 강제 발생)는 `VITE_DEBUG=true`일 때만 보이고, 서버는 `DEBUG=true` 환경에서만 해당 메시지를 받는다. 실제 배포에서는 둘 다 끈다.
