# GIT_WORKFLOW.md — 브랜치·커밋·푸시·PR·머지 규칙

`main`은 **항상 배포 가능한 상태**입니다. `main`에 머지되면 프론트가 groomingonline.site에 자동 배포됩니다.
모든 변경은 짧은 브랜치 → PR → 승인 1명 → Squash 머지로 들어갑니다.

## 1. 전체 흐름

```
이슈 생성 → 브랜치 생성 → 작은 커밋 여러 개 → main 기준 rebase → push
→ PR 생성 (템플릿 작성) → Vercel 미리보기 확인 → 리뷰 승인 1명 → Squash and merge
→ 브랜치 삭제 → 로컬 main 갱신
```

## 2. 브랜치

| 규칙 | 내용 |
| --- | --- |
| 기본 브랜치 | `main` (보호됨: 직접 push 금지, force push 금지, 삭제 금지, PR 승인 1명 필수) |
| 작업 브랜치 이름 | `<종류>/<이슈번호>-<짧은-설명>` 예: `feat/12-stat-engine`, `fix/31-audio-unlock` |
| 종류 | `feat` `fix` `refactor` `style` `docs` `test` `chore` `asset` |
| 수명 | 반나절 이내. 길어지면 쪼개서 먼저 머지 |
| 1 브랜치 = 1 이슈 | 다른 작업이 섞이면 브랜치를 나눈다 |

```bash
git switch main
git pull --ff-only
git switch -c feat/12-stat-engine
```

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

## 5. 푸시 전 동기화 (rebase)

PR을 열기 전, 그리고 리뷰 중 `main`이 바뀌면 rebase로 최신화합니다.

```bash
git fetch origin
git rebase origin/main
# 충돌 시: 파일 수정 → git add <파일> → git rebase --continue
# 포기:   git rebase --abort
pnpm test                       # rebase 후 다시 확인
git push -u origin feat/12-stat-engine
# 이미 push한 브랜치를 rebase했다면:
git push --force-with-lease     # 자기 브랜치에서만 허용. --force 금지
```

| 허용 | 금지 |
| --- | --- |
| 자기 브랜치 `--force-with-lease` | `main`에 push, `--force` |
| 자기 브랜치 rebase | 다른 사람 브랜치 rebase·force push (합의 없이) |
| 로컬에서 커밋 정리 (`git commit --amend`) | 머지된 커밋 수정 |

## 6. Pull Request

- 제목: 커밋 형식과 동일 (`feat(shared): add daily settlement`). Squash 머지 시 이 제목이 `main` 커밋 메시지가 된다.
- 본문: `.github/pull_request_template.md` 채우기. `Closes #12`로 이슈 연결.
- 크기: 변경 300줄 이내 권장(에셋 제외). 넘으면 쪼갠다.
- 작업 중이면 **Draft PR**로 먼저 올려 방향을 공유한다.
- 리뷰어: 최소 1명. 다른 역할 폴더를 건드렸으면 그 담당자를 꼭 넣는다.
- 미리보기: Vercel이 PR 댓글로 다는 미리보기 URL에서 직접 확인한 결과를 본문에 적는다.

## 7. 리뷰와 머지

1. 리뷰어는 30분 안에 리뷰 시작 (해커톤 중)
2. `must:` 코멘트가 모두 해결되고 승인 1개 이상
3. CI(typecheck, lint, test)가 초록
4. **작성자가** `Squash and merge` 클릭 (merge commit, rebase merge 사용 안 함)
5. 머지 후 원격 브랜치 자동 삭제(저장소 설정 `Automatically delete head branches` 켜기)
6. 로컬 정리

```bash
git switch main
git pull --ff-only
git branch -d feat/12-stat-engine
```

## 8. 충돌 줄이는 법

- `packages/shared/src/types.ts`, `messages.ts` 변경은 **단독 PR**로 먼저 올리고 Slack #dev에 공지. 다른 사람은 머지 후 바로 rebase.
- `balance.ts` 수치 조정은 A 담당이 모아서 한 번에.
- `package.json`·`pnpm-lock.yaml` 충돌: lock 파일은 직접 고치지 말고 `git checkout --theirs pnpm-lock.yaml && pnpm install` 후 커밋.
- 같은 파일을 두 사람이 동시에 크게 바꿔야 하면 먼저 말하고 순서를 정한다.

## 9. 배포

| 대상 | 방법 | 시점 |
| --- | --- | --- |
| 프론트 (Vercel) | `main` 머지 시 자동 배포. PR마다 미리보기 자동 생성 | 자동 |
| 서버 (Cloudflare) | A 담당이 `pnpm --filter server deploy` (`wrangler deploy`) | 서버 변경 PR 머지 직후 |

- 메시지 규약이 바뀌는 변경은 **서버를 먼저 배포**하고, 구버전 클라이언트도 깨지지 않는지 확인한 뒤 프론트를 머지한다.
- 배포 후 #dev에 `배포: server <커밋 해시> / 변경 요약` 한 줄 남긴다.

## 10. 긴급 수정 (hotfix)

시연 직전 `main`이 깨졌을 때:

```bash
git switch main && git pull --ff-only
git switch -c fix/<번호>-<설명>
# 최소 수정 → 테스트 → push → PR
```

- 리뷰어 1명이 즉시 승인. 그래도 `main` 직접 push는 하지 않는다.
- 원인을 모르면 먼저 되돌린다: GitHub PR 화면의 **Revert** 버튼 → 생성된 PR 머지.
- Vercel은 대시보드 Deployments에서 이전 배포로 **Instant Rollback** 가능.

## 11. 태그

해커톤 마일스톤에만 태그를 단다.

```bash
git tag -a v0.1.0 -m "1일 차 MVP: 생성→행동→정산 한 사이클"
git push origin v0.1.0
```

| 태그 | 의미 |
| --- | --- |
| `v0.1.0` | 1일 차 밤 MVP |
| `v1.0.0` | 2일 차 시연 버전 |
