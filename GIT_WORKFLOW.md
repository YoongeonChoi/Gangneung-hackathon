# GIT_WORKFLOW.md — 브랜치·커밋·푸시·PR·머지 규칙

개발은 모두 `dev` 브랜치에서 하고, 검증이 끝난 `dev`를 `main`에 머지합니다.
`main`은 **항상 배포 가능한 상태**이며, `main`에 머지되면 프론트가 groomingonline.site에 자동 배포됩니다.

## 1. 전체 흐름

```
(최초 1회) main에서 dev 생성
→ dev에서 개발 → 작은 커밋 → pull --rebase → dev에 push
→ Vercel의 dev 미리보기에서 확인
→ (마일스톤마다) dev → main PR 생성 → 리뷰 승인 1명 → Merge commit으로 머지
→ main 자동 배포
```

| 브랜치 | 역할 | 누가 push | 배포 |
| --- | --- | --- | --- |
| `main` | 배포용. 검증된 코드만 | 아무도 직접 push 안 함 (dev → main PR로만) | groomingonline.site (Production) |
| `dev` | 개발용. 세 명이 함께 커밋 | 전원 | Vercel 미리보기 (dev 브랜치 고정 URL) |

## 2. 브랜치

### 2.1 최초 1회: dev 만들기 (팀장)

```bash
git switch main
git pull --ff-only
git switch -c dev
git push -u origin dev
```

### 2.2 각자: dev 받아오기

```bash
git fetch origin
git switch dev            # 원격 dev를 따라가는 로컬 dev가 만들어짐
git pull --rebase
```

### 2.3 보호 규칙 (GitHub → Settings → Rules → Rulesets)

| 브랜치 | 규칙 |
| --- | --- |
| `main` | Restrict deletions, Block force pushes, Require a pull request before merging (승인 1명), Require status checks (CI) |
| `dev` | Restrict deletions, Block force pushes (직접 push는 허용) |

Settings → General → Pull Requests에서 **Allow merge commits만 켜고** Squash·Rebase merge는 끈다. `dev`는 머지 후에도 삭제되지 않도록 "Automatically delete head branches"는 끈다.

## 3. 커밋 메시지 (Conventional Commits)

```
<type>(<scope>): <요약>

<본문: 무엇을, 왜 (선택)>

<꼬리말: Refs #12 / BREAKING CHANGE: ... (선택)>
```

| type | 언제 |
| --- | --- |
| `feat` | 기능 추가 |
| `fix` | 버그 수정 |
| `refactor` | 동작 변화 없는 구조 변경 |
| `style` | 포맷, 세미콜론 등 (CSS 변경은 `feat`/`fix`) |
| `test` | 테스트 추가·수정 |
| `docs` | 문서 |
| `chore` | 설정, 의존성, 빌드 |
| `asset` | 이미지·사운드 에셋 추가·교체 |

| scope | 범위 |
| --- | --- |
| `shared` | packages/shared (게임 규칙, 타입) |
| `server` | apps/server |
| `scene` | PixiJS 장면·애니메이션 |
| `ui` | React 화면 |
| `media` | 사진·음원 처리 |
| `audio` | 사운드 |
| `net` | WebSocket·HTTP 클라이언트 |
| `balance` | 밸런스 수치만 변경 |

규칙:
- 요약은 50자 이내, 명령형, 마침표 없음. 한국어·영어 모두 가능하되 한 PR 안에서는 통일.
- 커밋 하나 = 의미 있는 한 단위. "wip", "수정", "asdf" 금지(로컬에서만 쓰고 push 전 정리).
- 메시지 형식·타입 변경은 꼬리말에 `BREAKING CHANGE:`를 쓰고 Slack #dev에 알린다.

예:
```
feat(shared): add daily settlement order
fix(net): resend hello after reconnect
balance: lower wash stamina cost to 30
asset(scene): add mature body parts
```

## 4. 커밋 전 확인

```bash
git add -p                      # 변경을 보면서 골라 담기 (실수로 .env 포함 방지)
pnpm typecheck && pnpm lint && pnpm test
git commit
```

절대 커밋하지 않는 것: `.env`, `.env.local`, `.dev.vars`, `node_modules/`, `dist/`, `.wrangler/`, 실제 친구 사진·음원, `CLAUDE.local.md`.

## 5. dev에 push하기

세 명이 같은 `dev`에 push하므로, **push 전에 항상 최신 dev를 rebase로 받아옵니다.**

```bash
# dev에서 작업하고 커밋한 뒤
git pull --rebase origin dev
# 충돌 시: 파일 수정 → git add <파일> → git rebase --continue
# 포기:   git rebase --abort
pnpm test                       # 다른 사람 변경과 합친 상태로 다시 확인
git push origin dev
```

| 허용 | 금지 |
| --- | --- |
| `git pull --rebase` 후 `git push` | `dev`·`main`에 `--force`, `--force-with-lease` |
| 아직 push하지 않은 로컬 커밋 정리 (`git commit --amend`, `git rebase -i`) | 이미 push한 커밋 수정 |
| 테스트를 통과한 상태로 push | 빌드·테스트가 깨진 상태로 push |

- push 거절(`rejected ... fetch first`)이 나오면 force하지 말고 `git pull --rebase origin dev`부터 다시 한다.
- `dev`를 깨뜨렸으면 바로 #dev에 알리고 고친다. 10분 안에 못 고치면 `git revert <커밋>`으로 되돌린다.
- 크거나 오래 걸리는 작업은 `dev`에서 개인 브랜치(`feat/<설명>`)를 따서 작업한 뒤 `dev`로 PR을 올려도 된다(선택).

## 6. dev → main Pull Request

`main` 머지는 마일스톤 단위로 합니다: 1일 차 밤 MVP, 2일 차 오후, 시연 직전.

1. GitHub에서 **base: `main` ← compare: `dev`**로 PR 생성
2. 제목: `release: <마일스톤 요약>` 예: `release: 1일 차 MVP (생성→행동→정산)`
3. 본문: `.github/pull_request_template.md` 채우기. 이번에 들어가는 기능과 `Closes #12, #15` 등 이슈 목록
4. dev 미리보기 URL에서 확인한 내용을 본문에 적는다
5. 머지 전 서버 변경이 있으면 서버를 먼저 배포한다 (9장)

## 7. 리뷰와 머지

1. 리뷰어(최소 1명, 작성자 외)는 30분 안에 리뷰 시작 (해커톤 중)
2. `must:` 코멘트가 모두 해결되고 승인 1개 이상
3. CI(typecheck, lint, test)가 초록
4. **Create a merge commit**으로 머지 (Squash·Rebase merge 사용 안 함: dev의 커밋 메시지를 그대로 main에 남기고, 두 브랜치 이력이 어긋나지 않게 하기 위해서)
5. `dev` 브랜치는 삭제하지 않는다
6. 로컬 정리

```bash
git switch dev
git pull --rebase origin dev      # 계속 dev에서 개발
```

## 8. 충돌 줄이는 법

- 작게 자주 커밋하고 자주 push한다(1~2시간에 한 번 이상). 오래 쌓아두면 rebase 충돌이 커진다.
- `packages/shared/src/types.ts`, `messages.ts` 변경은 **그것만 담은 커밋**으로 먼저 push하고 Slack #dev에 공지한다. 다른 사람은 바로 `git pull --rebase`.
- `balance.ts` 수치 조정은 A 담당이 모아서 한 번에.
- `pnpm-lock.yaml` 충돌: lock 파일은 직접 고치지 말고 `git checkout --theirs pnpm-lock.yaml && pnpm install` 후 `git add pnpm-lock.yaml && git rebase --continue`.
- 같은 파일을 두 사람이 동시에 크게 바꿔야 하면 먼저 말하고 순서를 정한다.

## 9. 배포

| 대상 | 방법 | 시점 |
| --- | --- | --- |
| 프론트 Production (Vercel) | `dev → main` 머지 시 자동 배포 | 자동 |
| 프론트 미리보기 (Vercel) | `dev`에 push할 때마다 자동 생성 (dev 브랜치 고정 URL) | 자동 |
| 서버 (Cloudflare) | A 담당이 `pnpm --filter server run deploy` (`wrangler deploy`) | `dev → main` 머지 직전 |

- `run`을 빼고 `pnpm --filter server deploy`라고 쓰면 pnpm 내장 `deploy` 명령(패키지를 폴더로 복사)이 실행돼 Cloudflare에 배포되지 않는다.
- 메시지 규약이 바뀌는 변경은 **서버를 먼저 배포**하고, 현재 `main` 클라이언트도 깨지지 않는지 확인한 뒤 `dev → main`을 머지한다.
- 배포 후 #dev에 `배포: server <커밋 해시> / 변경 요약` 한 줄 남긴다.

## 10. 긴급 수정 (hotfix)

시연 직전 `main`이 깨졌을 때:

1. 원인이 `dev`에서 고칠 수 있는 것이면: `dev`에서 고쳐 push → 바로 `dev → main` PR → 즉시 승인·머지
2. `dev`에 아직 main에 넣으면 안 되는 작업이 섞여 있으면: `main`에서 `hotfix/<설명>` 브랜치를 따서 고친 뒤 `main`으로 PR → 머지 후 **반드시 `main`을 `dev`에 다시 머지**

```bash
# 2번의 경우, 머지 후 dev에 반영
git switch dev
git pull --rebase origin dev
git merge origin/main -m "chore: merge hotfix from main into dev"
git push origin dev
```

- 원인을 모르면 먼저 되돌린다: GitHub PR 화면의 **Revert** 버튼 → 생성된 PR 머지.
- Vercel은 대시보드 Deployments에서 이전 배포로 **Instant Rollback** 가능.

## 11. 태그

`dev → main` 머지 후 `main`에서 태그를 단다.

```bash
git switch main && git pull --ff-only
git tag -a v0.1.0 -m "1일 차 MVP: 생성→행동→정산 한 사이클"
git push origin v0.1.0
git switch dev
```

| 태그 | 의미 |
| --- | --- |
| `v0.1.0` | 1일 차 밤 MVP |
| `v1.0.0` | 2일 차 시연 버전 |
