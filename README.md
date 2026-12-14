# 그루밍 온라인

친구 얼굴 사진을 붙인 동물을 하루 두 번(오전·오후)의 일과로 키우는 턴제 육성 웹 게임입니다.
강릉 2일 해커톤에서 만들었습니다.

- 플레이: <https://groomingonline.site>
- 게임 서버: `https://api.groomingonline.site`

## 목차

- [어떤 게임인가요](#어떤-게임인가요)
- [조작](#조작)
- [구조](#구조)
- [기술 스택](#기술-스택)
- [폴더 구조](#폴더-구조)
- [로컬에서 실행하기](#로컬에서-실행하기)
- [명령어](#명령어)
- [환경 변수](#환경-변수)
- [디버그 기능](#디버그-기능)
- [배포](#배포)
- [개발 규칙 요약](#개발-규칙-요약)
- [문서](#문서)
- [개인정보](#개인정보)

## 어떤 게임인가요

1. **만들기:** 이름 → 친구 얼굴 사진(사진 사용 동의 필수) → 울음소리(선택, 건너뛰면 기본 울음소리) 순서로 입력합니다. 서버가 색 등급과 초기 능력치를 뽑습니다.
2. **키우기:** 하루는 오전 일과 1번, 오후 일과 1번입니다. 실제 시간은 흐르지 않고, 일과를 해야 하루가 지나갑니다. 행동은 밥주기·간식주기·놀아주기·씻기기·재우기(오전만)·혼자두기 여섯 가지입니다. 행동마다 체력이 들고 배부름·행복·청결·우정이 바뀝니다.
3. **정산:** 오후 일과가 끝나면 하루 감소, 랜덤 이벤트, 기분 판정을 거친 정산 창이 뜹니다. "다음 날로"를 누르면 다음 날 오전이 됩니다.
4. **기분:** 행복 → 분노 → 짜증 → 멘헤라 순서로 나빠집니다. 기분이 나쁠수록 행동을 거부하는 일이 많아지고, 짜증일 때는 밥그릇 엎기 같은 사고가 생깁니다. 짜증이 이어지면 멘헤라가 되고, 멘헤라는 되돌릴 수 없습니다.
5. **성장:** 수유기 → 발달기 → 성숙기 → 노년기 순서로 자랍니다. 발달기·성숙기에는 좋은 일과 나쁜 일이 랜덤하게 일어납니다.
6. **엔딩:**
   - **떠남:** 멘헤라가 된 뒤 정산이 몇 번 지나면 울타리를 넘어 떠나고, 편지를 남깁니다.
   - **방생:** 노년기에 "이제 보내줄까요?"에서 방생을 고르면 들판으로 걸어가고, 추억 카드를 남깁니다.
   - 엔딩 뒤 "새로 키우기"를 누르면 서버의 펫·사진·기록을 지우고 처음부터 다시 시작합니다.

모든 수치(증감량, 확률, 기간, 기분 기준)는 [`GAME_RULES.md`](./GAME_RULES.md)와 [`packages/shared/src/balance.ts`](./packages/shared/src/balance.ts)에만 있습니다. 둘이 다르면 버그입니다.

## 조작

| 입력 | 동작 |
| --- | --- |
| 클릭·터치 | 행동 버튼, 정산·선택 창 |
| 행동 버튼에 마우스 올리기, 키보드 Tab | 행동 설명 툴팁 (터치 화면은 버튼의 `?`) |
| 오른쪽 위 소리 버튼 | 음소거, 음량(전체·배경음악·효과음). 패널은 `Esc`로 닫힘 |
| **F1** | **처음부터 다시** (아래 참고) |

### F1: 처음부터 다시

체험 부스에서 다음 사람에게 넘길 때 쓰는 운영용 단축키입니다. 화면에는 안내가 없습니다.

- 어느 화면에서든 F1을 누르면 지금 펫을 **서버에서 지우고**(펫·얼굴 사진·울음소리·기록) 생성 1단계로 돌아갑니다. **확인 창 없이 바로 지웁니다.**
- 꾹 눌러도 한 번만 실행됩니다. 브라우저의 F1 도움말은 열리지 않습니다. `Shift`·`Ctrl`·`Alt`·`Cmd`와 함께 누르면 무시합니다.
- 펫을 만드는 중(만들기 요청 대기)에 눌러도, 뒤늦게 만들어진 펫까지 지웁니다.
- 인터넷이 끊기는 등으로 지우지 못하면 게임을 그대로 이어서 연결하고, "처음으로 돌아가지 못했어요…" 안내를 띄웁니다. 다시 F1을 누르면 됩니다.
- 토큰이 맞지 않는 기기("들어갈 수 없어요" 창)에서는 서버의 펫은 건드리지 않고 이 기기의 접속 정보만 지웁니다.
- **맥:** 기본 설정에서는 F1이 화면 밝기 키입니다. `fn` + `F1`을 누르거나, 시스템 설정 → 키보드에서 "F1, F2 등의 키를 표준 기능 키로 사용"을 켜세요.
- 키보드가 없는 휴대폰에서는 엔딩의 "새로 키우기"를 쓰거나 브라우저의 사이트 데이터를 지우세요(후자는 서버의 펫이 남습니다).

## 구조

```
[브라우저] React · Zustand · Howler · SVG/Canvas
   │ HTTPS (HTML·JS·에셋)          │ HTTP (만들기·사진·삭제) · WebSocket (게임)
   ▼                               ▼
[Vercel]                       [Cloudflare Worker]  api.groomingonline.site
groomingonline.site               │ petId로 찾아 넘김
                                  ▼
                           [Durable Object: PetRoom]  펫 1마리 = 객체 1개
                             게임 규칙 실행 · SQLite (상태, 기록, 사진·울음소리)
```

- **서버가 진실입니다.** 클라이언트는 `{ type: 'act', action: 'feed' }` 같은 의도만 보냅니다. 추첨과 계산, 저장은 모두 PetRoom이 하고, 화면은 서버 응답만 반영합니다.
- **게임 규칙은 공용 순수 함수입니다.** `packages/shared`의 `applyAction`, `settleDay` 등은 시간과 난수를 인자로 받습니다. 서버가 이 함수들을 부르고, 테스트는 시드를 고정합니다.
- **로그인이 없습니다.** 펫을 만들면 `petId`와 `token`이 발급되고 브라우저의 `localStorage['go:pet']`에 저장됩니다. 서버는 토큰의 SHA-256 해시만 가집니다.
- **WebSocket Hibernation API**를 써서, 한가한 연결은 객체가 메모리에서 내려가도 끊기지 않습니다.

자세한 API·메시지·오류 코드·데이터 모델은 [`ARCHITECTURE.md`](./ARCHITECTURE.md)에 있습니다.

## 기술 스택

| 영역 | 사용 |
| --- | --- |
| 프론트 | Vite 6, React 19, TypeScript, Zustand 5 |
| 장면 | 방·우리·캐릭터는 React + SVG, 엔딩 연출은 Canvas 2D |
| 소리 | Howler.js. 효과음·기본 울음소리·배경음악은 스크립트로 합성한 자체 제작 소리 |
| 얼굴 사진 | 브라우저 FaceDetector(지원하는 경우) 또는 가운데 자르기 → Canvas로 WebP 변환. HEIC는 Safari에서 직접 읽음 |
| 서버 | Cloudflare Workers + Durable Objects (SQLite), Wrangler 4 |
| 검증 | zod (메시지·업로드 스키마, 서버·클라이언트 공용) |
| 테스트 | Vitest |
| 글꼴 | Jua (OFL-1.1, `@fontsource/jua`로 번들, 외부 요청 없음) |
| 배포 | Vercel (프론트), Cloudflare (서버) |

## 폴더 구조

```
packages/shared/src/      공용 (A)
  types.ts                  모든 공용 타입
  messages.ts               WebSocket 메시지 zod 스키마, 오류 문구
  balance.ts                모든 밸런스 수치 (as const)
  engine.ts                 applyAction, settleDay 등 순수 함수
  rng.ts                    시드 가능한 난수 (mulberry32)
apps/server/src/          게임 서버 (A)
  index.ts                  Worker 진입점: 라우팅, CORS, 업로드 검사
  PetRoom.ts                Durable Object: WebSocket, SQLite, 엔진 호출
  game.ts · ending.ts       행동·정산·노년기·엔딩 처리
  db.ts · auth.ts · cors.ts · validation.ts
apps/web/src/             프론트
  App.tsx                   화면 전환, F1 처음부터 다시
  ui/                       React 화면 (C)
  scene/                    방·캐릭터 장면, 엔딩 연출 (B)
  media/                    사진 자르기·변환, 울음소리 검사 (C)
  audio/                    Howler 사운드 매니저 (C)
  net/                      HTTP API, WebSocket 재연결 (C)
  store/                    Zustand: 서버 상태 미러 + 화면 상태 (C)
apps/web/public/assets/   효과음·배경음악 (ASSETS.md)
index.html                메인페이지 디자인 데모 (저장소에만 있고 배포하지 않음)
vercel.json               Vercel 빌드 설정, 보안 헤더(CSP)
```

괄호는 담당 역할입니다: A = 공용·서버, B = 장면·연출, C = 화면·네트워크·미디어·소리.

## 로컬에서 실행하기

필요한 것:
- **Node.js 22.19 이상.** Wrangler 4가 요구합니다.
- **pnpm.** 10.28에서 확인했습니다. npm과 yarn은 쓰지 않습니다.

1. 의존성을 설치합니다.

   ```bash
   pnpm install
   ```

2. 프론트 환경 파일을 만듭니다. 기본값(`VITE_API_URL=http://localhost:8787`)이면 로컬 서버를 봅니다.

   ```bash
   cp apps/web/.env.example apps/web/.env.local
   ```

3. 게임 서버를 띄웁니다(`http://localhost:8787`).

   ```bash
   pnpm --filter server dev
   ```

4. 다른 터미널에서 프론트를 띄웁니다(`http://localhost:5173`).

   ```bash
   pnpm --filter web dev
   ```

5. 브라우저에서 <http://localhost:5173>을 엽니다.

로컬 서버는 `http://localhost:5173`의 요청을 허용합니다(CORS). 데이터는 wrangler의 로컬 저장소(`apps/server/.wrangler/`)에 쌓입니다.

## 명령어

| 명령 | 내용 |
| --- | --- |
| `pnpm install` | 의존성 설치 |
| `pnpm --filter web dev` | 프론트 개발 서버 :5173 |
| `pnpm --filter server dev` | 게임 서버 `wrangler dev` :8787 |
| `pnpm --filter web build` | 프론트 운영 빌드 → `apps/web/dist` |
| `pnpm test` | 전체 테스트 (Vitest) |
| `pnpm --filter shared test` | 게임 규칙 테스트만 |
| `pnpm typecheck` | 전 패키지 `tsc --noEmit` |
| `pnpm lint` | ESLint |
| `pnpm --filter web sounds` | 효과음·배경음악 다시 합성 (ffmpeg 필요) |
| `pnpm --filter server run deploy` | 서버 배포 (`wrangler deploy`, Cloudflare 로그인 필요) |

변경을 올리기 전에는 아래가 모두 통과해야 합니다.

```bash
pnpm typecheck && pnpm lint && pnpm test
```

`pnpm format`은 저장소 전체를 다시 씁니다. 바꾼 파일만 맞출 때는 `pnpm exec prettier --write <파일>`을 쓰세요.

## 환경 변수

| 위치 | 이름 | 설명 |
| --- | --- | --- |
| `apps/web/.env.local` | `VITE_API_URL` | 게임 서버 주소. 비우면 개발 서버는 `http://localhost:8787`, 운영 빌드는 `https://api.groomingonline.site` |
| `apps/web/.env.local` | `VITE_DEBUG` | `true`면 `?preview=` 미리보기를 켭니다 (아래 디버그 기능) |
| `apps/server/.dev.vars` | `DEBUG` | `true`면 WebSocket `debug` 명령을 받습니다. 로컬에서만 씁니다 |
| `apps/server/wrangler.toml` `[vars]` | `ALLOWED_ORIGINS` | 쉼표로 구분한 CORS 허용 목록. 넣으면 기본 목록 대신 씁니다 |

`.env.local`과 `.dev.vars`는 커밋하지 않습니다(공개 저장소). `.env.example`만 커밋합니다. `.env.local`은 운영 빌드에도 읽히니, 로컬에서 운영용으로 빌드할 때는 `VITE_API_URL`을 지우거나 운영 주소로 바꾸세요.

## 디버그 기능

배포에서는 둘 다 끕니다.

- **프론트(`VITE_DEBUG=true`):** `?preview=senior`, `left`, `released`, `sound`로 노년기 선택·엔딩 연출·소리 화면을 서버 없이 미리 봅니다.
- **서버(`DEBUG=true`):** WebSocket으로 아래 명령을 받습니다. 화면 메뉴는 아직 없어서 개발자 도구나 테스트 스크립트에서 보냅니다.
  - `{ "type": "debug", "cmd": "skipDays", "arg": 날짜 수 }`
  - `{ "type": "debug", "cmd": "setMood", "arg": "happy" | "angry" | "annoyed" | "broken" }`
  - `{ "type": "debug", "cmd": "forceEvent", "arg": 이벤트 id }`

## 배포

| 대상 | 방법 | 시점 |
| --- | --- | --- |
| 프론트 운영 (Vercel) | `main`에 머지되면 자동 배포 | 자동 |
| 프론트 미리보기 (Vercel) | `dev`에 push할 때마다 자동 생성 | 자동 |
| 서버 (Cloudflare) | `pnpm --filter server run deploy` | `dev → main` 머지 **직전** |

- **서버를 먼저 배포하고 머지합니다.** `main`에 머지하면 새 프론트가 바로 나가므로, 새 프론트가 기대하는 서버가 먼저 떠 있어야 합니다.
- **`run`을 빼면 안 됩니다.** `pnpm --filter server deploy`는 pnpm 내장 `deploy`(패키지를 폴더로 복사)라서 Cloudflare에 아무것도 올라가지 않습니다.
- **서버 주소:** `wrangler.toml`의 `custom_domain = true`로 `api.groomingonline.site`가 연결됩니다. `groomingonline.site` DNS가 배포하는 Cloudflare 계정에 있어야 합니다.
- **Vercel 설정:** 저장소 루트의 `vercel.json`이 설치·빌드·출력 폴더와 보안 헤더(CSP 등)를 정합니다. API 주소를 바꾸면 CSP도 같이 고칩니다.

## 개발 규칙 요약

AI 코딩 에이전트와 사람 모두 [`AGENTS.md`](./AGENTS.md)를 먼저 읽습니다. 핵심은 다음과 같습니다.

1. 랜덤 추첨과 스탯 계산은 서버(Durable Object)에서만 합니다.
2. 수치는 `balance.ts` 한 곳에만 둡니다. 바꾸면 `GAME_RULES.md`도 같이 고칩니다.
3. `engine.ts`는 순수 함수입니다. `Date.now()`와 `Math.random()`을 직접 부르지 않습니다.
4. 타입은 `packages/shared/src/types.ts`가 기준입니다. 메시지를 바꾸면 `ARCHITECTURE.md`도 고칩니다.
5. 비밀값, 실제 사람 사진, 실존 캐릭터를 닮은 에셋은 커밋하지 않습니다.
6. 개발은 `dev`에서 하고 `main`에는 `dev → main` PR로만 반영합니다. 커밋 메시지는 Conventional Commits(`feat(shared): …`)를 따릅니다.

## 문서

| 문서 | 내용 |
| --- | --- |
| [`AGENTS.md`](./AGENTS.md) | 작업 규칙 (AI 에이전트·사람 공통) |
| [`GAME_RULES.md`](./GAME_RULES.md) | 게임 규칙과 밸런스 수치 |
| [`ARCHITECTURE.md`](./ARCHITECTURE.md) | 시스템 구조, HTTP API, WebSocket 메시지, 데이터 모델, 배포 설정 |
| [`DESIGN.md`](./DESIGN.md) | 화면, 디자인 토큰, 장면·애니메이션, 에셋 규격, 접근성 |
| [`CONTRIBUTING.md`](./CONTRIBUTING.md) | 코드 스타일, 테스트, 리뷰 기준 |
| [`GIT_WORKFLOW.md`](./GIT_WORKFLOW.md) | 브랜치, 커밋, PR, 머지, 배포 순서 |
| [`ASSETS.md`](./ASSETS.md) | 에셋 출처와 라이선스 |

## 개인정보

- **어디에 저장되나요:** 친구 얼굴 사진과 울음소리는 그 펫의 Durable Object(SQLite)에만 저장됩니다. 사진은 브라우저에서 얼굴 부분만 잘라 작게 줄인 뒤 올립니다.
- **어떻게 지우나요:** 엔딩의 "새로 키우기"나 F1을 누르면 서버에서 펫·사진·울음소리·기록을 모두 지웁니다.
- **사진 사용 동의:** 동의를 체크해야 펫을 만들 수 있습니다.
- **로그와 테스트:** 로그에는 이미지 데이터, 토큰, 원본 파일 이름을 남기지 않습니다. 테스트에는 코드로 만든 더미 이미지만 씁니다.
