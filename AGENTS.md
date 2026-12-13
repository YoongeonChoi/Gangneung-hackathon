# AGENTS.md — AI 코딩 에이전트 작업 규칙

이 파일은 이 저장소에서 일하는 AI 코딩 에이전트(Claude Code, Codex, Cursor 등)가 **작업 전에 반드시 읽는** 규칙입니다.
사람이 읽어도 같은 규칙이 적용됩니다. 규칙끼리 충돌하면 이 파일 → CONTRIBUTING.md → 나머지 문서 순으로 우선합니다.

## 1. 프로젝트 한 줄 요약

친구 사진을 얼굴에 합성한 동물을 오전·오후 일과(하루 2턴)로 키우는 턴제 육성 웹 게임.
프론트는 Vercel(groomingonline.site), 게임 서버는 Cloudflare Durable Object(api.groomingonline.site).

## 2. 먼저 읽을 문서

작업 종류에 따라 아래 문서를 먼저 연다. 추측으로 규칙을 만들지 않는다.

| 작업 | 먼저 읽을 문서 |
| --- | --- |
| 게임 규칙, 수치, 기분, 이벤트 | `docs/GAME_RULES.md`, `packages/shared/src/balance.ts` |
| 서버, API, WebSocket | `docs/ARCHITECTURE.md` |
| 화면, 애니메이션, 에셋 | `docs/DESIGN.md` |
| 커밋, 브랜치, PR | `docs/GIT_WORKFLOW.md` |
| 코드 스타일, 테스트 | `CONTRIBUTING.md` |

## 3. 명령어

```bash
pnpm install                     # 의존성 설치 (npm, yarn 사용 금지)
pnpm --filter web dev            # 프론트 개발 서버 :5173
pnpm --filter server dev         # wrangler dev :8787
pnpm test                        # 전체 테스트 (Vitest)
pnpm --filter shared test        # 게임 규칙 테스트만
pnpm lint                        # ESLint
pnpm typecheck                   # tsc --noEmit (전 패키지)
pnpm format                      # Prettier
```

작업을 끝냈다고 보고하기 전에 **`pnpm typecheck && pnpm lint && pnpm test`를 실행해 통과를 확인**한다. 실행하지 못했다면 못 했다고 명시한다.

## 4. 절대 규칙 (어기면 PR 거절)

1. **서버가 진실이다.** 랜덤 추첨(색, 초기 스탯, 거부, 이벤트)과 스탯 계산은 Durable Object에서만 한다. 클라이언트는 `act` 같은 의도만 보내고, 결과를 서버 응답으로만 반영한다. 클라이언트에서 스탯을 직접 바꾸는 코드를 만들지 않는다.
2. **수치는 `balance.ts` 한 곳에만.** 증감량, 확률, 임계값, 기간을 다른 파일에 숫자로 직접 쓰지 않는다(매직 넘버 금지). 수치를 바꾸면 `docs/GAME_RULES.md`도 같은 PR에서 고친다.
3. **게임 규칙은 순수 함수.** `packages/shared/src/engine.ts`의 함수는 입출력만 있고, `Date.now()`, `Math.random()`, 네트워크, 저장소를 직접 부르지 않는다. 시간(`now`)과 난수 생성기(`rng`)는 인자로 받는다.
4. **타입은 `packages/shared/src/types.ts`가 기준.** 서버와 클라이언트가 같은 타입을 import한다. 메시지 형식을 바꾸면 `docs/ARCHITECTURE.md`도 같이 고친다.
5. **비밀값 커밋 금지.** `.env*`(단, `.env.example` 제외), `.dev.vars`, 토큰, API 키를 커밋하지 않는다. 저장소는 공개 저장소다.
6. **친구 사진·음원은 개인정보.** 로그에 이미지 데이터, 토큰, 원본 파일명을 남기지 않는다. 테스트 픽스처에 실제 사람 사진을 넣지 않는다(생성한 더미 이미지 사용).
7. **기존 에셋을 흉내 내지 않는다.** 실존 캐릭터·브랜드를 닮은 에셋을 만들거나 가져오지 않는다. 외부 에셋은 `docs/ASSETS.md`에 라이선스를 기록한 것만 쓴다.
8. **개발은 `dev` 브랜치에서만.** `main`에는 절대 직접 커밋·푸시하지 않는다(`dev → main` PR로만 반영). 에이전트는 `dev`에 커밋까지만 하고, push와 PR 머지는 사람이 한다.

## 5. 디렉터리 책임

```
packages/shared/src/
  types.ts        # 모든 공용 타입
  balance.ts      # 모든 밸런스 수치 (as const)
  engine.ts       # applyAction, settleDay, computeMood, rollPet 등 순수 함수
  rng.ts          # 시드 가능한 난수 생성기 (mulberry32)
  messages.ts     # WebSocket 메시지 타입 + zod 스키마
apps/server/src/
  index.ts        # Worker 진입점: 라우팅, CORS, 업로드 처리
  PetRoom.ts      # Durable Object: WebSocket(Hibernation API), SQLite, engine 호출
  db.ts           # SQLite 스키마·쿼리
apps/web/src/
  scene/          # PixiJS 장면, 컷아웃 리그, 애니메이션 (B)
  ui/             # React 화면·컴포넌트 (C)
  media/          # 사진 자르기·가공, 음원 검사 (C)
  audio/          # Howler 사운드 매니저 (C)
  net/            # WebSocket 클라이언트, 재연결, HTTP API (C)
  store/          # Zustand: 서버 상태 미러 + UI 상태
```

다른 역할의 폴더를 크게 고쳐야 하면 PR 설명에 이유를 쓰고 해당 담당자를 리뷰어로 지정한다.

## 6. 작업 방식

- **작게 나눈다.** 커밋 하나는 의미 있는 한 단위. 작업 시작 전 `git switch dev && git pull --rebase origin dev`로 최신화한다.
- **먼저 계획.** 3개 이상 파일을 바꾸는 작업은 바꿀 파일과 이유를 먼저 짧게 정리한 뒤 시작한다.
- **테스트 먼저(게임 규칙).** `engine.ts`를 바꿀 때는 실패하는 테스트를 먼저 쓰고 구현한다. 난수가 들어가는 테스트는 시드를 고정한다.
- **모르는 규칙은 묻는다.** `docs/GAME_RULES.md`의 "결정 필요" 항목에 걸리는 동작은 임의로 정하지 말고 TODO 주석 + PR 설명에 질문을 남긴다.
- **새 의존성은 신중히.** 패키지를 추가하면 PR 설명에 이유와 대안을 한 줄 쓴다. 번들 크기가 큰 라이브러리(>100KB gzip)는 사전 합의.
- **생성 파일 정리.** 디버그용 `console.log`, 사용하지 않는 import, 주석 처리된 코드 블록을 남기지 않는다.

## 7. 자주 하는 실수

| 실수 | 올바른 방법 |
| --- | --- |
| 클라이언트에서 `stats.hunger += 30` | 서버에 `{type:'act', action:'feed'}` 전송 후 `actionResult` 반영 |
| `if (mood < 40)` 처럼 숫자 직접 사용 | `BALANCE.mood.annoyedBelow` 사용 |
| `Math.random()`을 engine 안에서 호출 | `rng: () => number`를 인자로 받기 |
| Durable Object에서 `setInterval`로 시간 처리 | 턴 기반이므로 타이머 불필요. 필요하면 DO Alarm |
| WebSocket을 `ws.accept()`로 받기 | `this.ctx.acceptWebSocket(ws)` (Hibernation API) |
| `URL.createObjectURL` 후 해제 안 함 | 교체·언마운트 시 `URL.revokeObjectURL` |
| 첫 클릭 전에 소리 재생 | 타이틀 "시작하기" 클릭에서 오디오 잠금 해제 후 재생 |

## 8. 완료 보고 형식

작업을 마치면 아래 형식으로 보고한다.

```
변경 요약: (한두 줄)
바꾼 파일: (목록)
검증: typecheck ✅ / lint ✅ / test ✅ (실행 못 했으면 사유)
확인 방법: (사람이 직접 눌러볼 순서)
남은 질문/TODO: (있으면)
```
