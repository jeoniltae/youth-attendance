# 검증 기록: 출석현황 선생님 포함 체크박스

- 검증일: 2026-12-19
- 기준 커밋: `f5c8fed` (작업 트리 변경 없음에서 시작)
- 기능 범위: `7e427df..f5c8fed` — `main...HEAD`는 `dev`에 쌓인 이전 기능까지 포함해 이 기능 범위만 따로 잡았다

## 실행한 명령

| 순서 | 명령 | 결과 |
|---|---|---|
| 1 | `npx tsc --noEmit` | 통과 (출력 없음) |
| 2 | `npm run test:e2e` | 172 passed (두 번 실행, 둘 다 172 passed) |
| 3 | `node scripts/verify-notes-lib.mjs` | exit 0 — 통과: 토큰·기간 경계·일요일 수·체크 가능 날짜·분석 주소 |
| 4 | `node scripts/verify-service-dates.mjs` | exit 0 — 통과: 체크 대상 날짜 10개, 15년 매일, 예배일 목록, 조회 구간, 집계 네 곳 |
| 5 | `node scripts/verify-absence.mjs` | exit 0 — 모든 검사 통과 |
| 6 | `npm run build` | exit 0 — Compiled successfully, `/history` 정적 라우트 |
| 7 | `node scripts/verify-local-only-routes.mjs` | 통과: 운영 빌드 라우트 28개에 개발 전용 라우트 없음, 번들에 링크 없음 |

- e2e 서버 로그의 hydration 경고 1건은 `notes/c/[token]`(말씀노트 체크, 테스트 고정 시계와 서버 날짜 차이)에서 났다. 이번 변경 범위 밖이고 테스트는 통과한다.

## 동작 확인

E2E가 spec 시나리오 1~5를 덮는다(`tests/e2e/history-teachers.spec.ts` 5개). 시나리오 6(모바일 배치)은 아래 측정, 시나리오 7(사용 안내)은 `guide.spec.ts` 17개 통과와 BUILD 작업 3에서 확인한 캡처로 대신한다.

### 넘침·터치 대상 측정 (조회 카드, 선생님 포함 해제 상태, 가짜 응답)

| 폭 | 가로 넘침 | 콘솔 오류·경고 | 44px 미만 |
|---|---|---|---|
| 360 · 390 | 없음 | 0 | 이전·다음 예배일 32×32, 날짜·기간 select 높이 37, 오전·오후 57~59×34, 체크박스 input 16×16 |
| 768 · 1024 · 1280 | 없음 | 0 | 같은 항목(오전·오후 61~63×37) |

- 체크박스 input은 16px이지만 감싼 `label`이 88×44(모바일)·97×44(태블릿 이상)라 누르는 자리는 44px 이상이다
- 나머지는 이번 변경 전부터 있던 크기다. 오전·오후 버튼은 이번에 너비만 줄었고(남는 폭 채움 → 글자 폭) 높이는 그대로다
- 예배 줄 높이: 360·390px 58px, 768px 이상 61px. 체크박스가 버튼과 같은 줄(세로 중심 차 2px 미만)
- 스크린샷(저장소 밖): `(세션 임시 폴더)/history-card-<폭>.png` (BUILD 작업 1에서 촬영, 그 뒤 `src/app/history/page.tsx` 변경 없음)

### 게이트
- 게이트 렌더 차단 코드(`isLoading`에 인증 여부)는 바꾸지 않았다. `gates.spec.ts`가 172개 안에서 통과

## regression-check 결과

| 영역 | 해당 여부 | 결과 | 확인 수단 |
|---|---|---|---|
| A 출석 토글 | 무관 | — | 변경 파일 없음 |
| B 인증 게이트 | 해당(`/history`·`/guide`) | 통과 | E2E `gates.spec.ts`, 렌더 차단 코드 미변경(코드 확인) |
| C 학생·교사 수정 | 무관 | — | 변경 파일 없음 |
| D 집계 숫자 | 해당(`/history` 집계 입력) | 통과 | E2E `absentees.spec.ts`(포함 기본값에서 기존 숫자 그대로)·`history-teachers.spec.ts`(해제 시 학생 기준, 개근+부분+결석=명단), `verify-service-dates`·`verify-absence` |
| E 말씀노트 토큰 API | 무관 | — | 변경 파일 없음 |
| F 보안 기본선 | 항상 | 통과 | `git diff --name-only 7e427df..HEAD`에 `.env*`·`legacy-gas.json` 없음, 테스트·캡처 이름은 더미(`guide/mock/data.json`) |

## 남은 리스크
- 기존 컨트롤의 44px 미만 높이(화살표·select·오전·오후)는 이번 범위 밖이다. REVIEW에서 다룰지 정한다
- 사람이 할 확인: 실기기 휴대폰에서 체크박스를 눌러 보기(선택). 시트에 쓰지 않는 화면이라 실시트 위험은 없다
