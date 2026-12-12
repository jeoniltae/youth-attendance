# 검증 기록: 404·오류 화면 (2026-12-12)

- 시작 시점: `733c628`, 작업 트리 깨끗함
- 검증 중 수정: `src/app/not-found.tsx` 1건 (아래 "발견·수정")
- 실시트 접속 없음 — 모든 서버는 구글 환경변수 3개를 무효값으로 덮어 띄움

## 실행한 명령 (수정 뒤 다시 실행한 결과)

| 명령 | 결과 |
|---|---|
| `npm run test:e2e` | 113 passed (수정 전·후 모두) |
| `npx tsc --noEmit` | exit 0 |
| `node scripts/verify-notes-lib.mjs` | 통과 |
| `npm run build` | exit 0 |
| `node scripts/verify-local-only-routes.mjs` | 통과 — 운영 라우트 25개에 `/registry`·`/teachers`·`/api/stats/rates`·`/api/registry` 없음 |
| 새 파일 5개 hex·`style=` 검사 | 없음 |

## 운영 빌드 화면 확인 (`next start -p 3201`, Playwright)

| 주소 | 폭 | 결과 |
|---|---|---|
| `/registry`·`/teachers`·`/this-page-does-not-exist` | 360·390·768 | 404, 제목 "길을 잃었나 봐요", 링크 `/`·`/guide`, 가로 넘침 없음, 한 단 |
| 같은 주소 | 1024·1280 | 같음, 그림·글 두 단 |
| `/guide?temp-boom` (임시 예외 빌드) | 390·1280 | global-error 잠든 양, 탭 제목 "잠시 문제가 생겼어요", 오류 문구 비노출, 다시 시도 버튼, 출석 화면 링크 → `/` 이동 후 오류 화면 사라짐 |

- 콘솔 오류 1건은 모든 페이지 공통인 Vercel Analytics 스크립트(`/_vercel/insights/script.js`) 로드 실패 — 로컬에만 없는 파일이라 의도된 것
- 스크린샷(저장소 밖): 세션 임시 폴더 `prod-404-{360,390,768,1024,1280}.png`(`/registry`), `prod-gerr-{390,1280}.png`
- error.tsx(페이지 단위)는 BUILD에서 dev 서버로 확인(390·1280, 다시 시도 동작)

## 발견·수정

- 운영 빌드에서 404 탭 제목이 "서울광염교회 고등부 출석체크"로 떴다. React `<title>` 요소가 하이드레이션 뒤 루트 metadata 제목 뒤로 밀렸다(head에 title 3개, 첫째가 루트 제목). dev 서버에서는 재현되지 않아 E2E가 통과했다
- `not-found.tsx`를 `export const metadata = { title: "페이지를 찾을 수 없어요" }`로 바꿈 → 운영 빌드에서 title 1개만 남고 15개 경우 모두 제목 일치
- global-error 임시 예외: layout 서버 throw는 정적 빌드를 깨뜨려 `providers.tsx`에 쿼리일 때만 던지는 한 줄을 넣고, 확인 뒤 백업본으로 되돌림 → `git status`에 providers 없음, `src/`에 `TEMP-GLOBAL` 0건, 깨끗한 코드로 다시 build

## 남은 리스크

- E2E의 탭 제목 검사는 dev 서버라 운영 빌드의 head 순서 문제를 잡지 못한다 (이번 수정은 수동 확인으로만 보장)
- global-error는 시스템 글꼴 (계획 단계에서 받아들임)
- 404 상단 작은 글씨(`404 · 페이지 없음`)의 한글 자간이 벌어져 보임 — REVIEW UI 리뷰에서 판단
