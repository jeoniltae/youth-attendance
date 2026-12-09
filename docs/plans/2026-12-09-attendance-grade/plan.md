# 구현 계획: 교적부 출석등급 컬럼

- spec: ./spec.md
- 상태: 완료 (2026-12-09 SHIP — deploy-gate GO `df79eb9`. 이력: 리뷰 완료 — 4건 수정·1건 문서 보완·2건 수용, 검증 완료 `5f497b2`)

## 개요

교적부(`/registry`) 학생 표의 출석률(1년기준) 바로 뒤에 `출석등급`(상·중·하·장결, 새친구는 `새친구`) 컬럼을 추가한다. 등급은 표에 보이는 출석률(정수 %)에서 계산하고, 출석률 막대(`RateBar`) 색 경계도 같은 상수로 맞춘다. 시트·타입·API는 바꾸지 않는다.

## 설계 결정

- **경계값은 `src/lib/attendance-grade.ts` 한 곳에 둔다.**
  - `GRADE_HIGH = 82`, `GRADE_MID = 22` 상수와 `attendanceGrade(rate)` 함수: `rate >= 82` 상 / `>= 22` 중 / `> 0` 하 / 그 외 장결.
  - 입력은 정수 %라서 "1% 이상"과 "0 초과"가 같다. 음수·100 초과 같은 이상값은 범위 밖 그대로 비교한다(음수는 장결, 100 초과는 상).
  - 정렬 순위 함수 `gradeRank`도 여기에 둔다: 상 4 > 중 3 > 하 2 > 장결 1 > 새친구 0.
- **새친구 판단은 학년 값(`grade === "새친구"`)으로 한다.** 교적부의 새친구 탭·`gradeRank`와 같은 기준이다.
- **표 값은 `RegistryRow`에 합친다.** 기존 주석대로 rates가 늦게 도착할 때 행 값 캐시 문제가 있어 accessorFn을 쓰지 않는다. `RegistryRow`에 `attGrade: "상" | "중" | "하" | "장결" | "새친구"`를 추가하고, `data` useMemo에서 `rate1y`와 함께 계산한다.
- **rates가 없을 때(응답 전·실패)는 셀에 `—`를 그린다.** 출석률 셀과 같은 조건(`rates ?`)을 쓴다. 새친구도 rates가 없으면 `—`로 통일한다.
- **배지 모양:** 기존 토큰만 쓴다. 상 `teal`, 중 `gold`, 하 `stamp` 테두리, 장결 `stamp` 채움(+ `stamp-foreground` 글자), 새친구는 색 없는 `ink/60` 글자. 크기는 표의 다른 작은 글자(`text-xs`)에 맞춘다.
- **`RateBar` 색 경계:** `tone`이 `GRADE_HIGH`·`GRADE_MID`를 import해서 쓴다. 0%는 막대 폭이 0이라 색이 보이지 않으므로 장결용 색은 따로 두지 않는다. 파일 머리 주석의 80/50 설명도 고친다. `AttendanceHighlights.tsx` 주석("중간 gold = RateBar의 중간 대역")은 의미가 그대로라 고치지 않는다.
- **테스트:** 새 파일 `tests/e2e/attendance-grade.spec.ts`. `homeroom.spec.ts`의 `openRegistry` 방식대로 `/api/roster`·`/api/stats/rates` 가짜 응답과 `registry_token` sessionStorage로 진입한다. 더미 이름만 쓴다.
- **스킬:** `karpathy-guidelines`, `ponytail`(lite), `react-best-practices`. `design: existing`이라 `frontend-design`은 부르지 않는다.

## 작업 목록

### 1단계: 기반
- [x] 작업 1: 등급 계산 lib와 `RateBar` 색 경계 변경

### 체크포인트: 기반
- [x] `npx tsc --noEmit` 통과, `npm run test:e2e` 기존 54개 통과
- [x] 사용자 확인 후 다음으로 진행

### 2단계: 핵심 기능
- [x] 작업 2: 교적부 `출석등급` 컬럼 + E2E

### 체크포인트: 핵심 기능
- [x] spec 시나리오 1~5 E2E 통과, 360·1280px 화면 확인
- [x] 사용자 확인 후 다음으로 진행

### 3단계: 마무리
- [x] 작업 3: 문서 갱신

### 체크포인트: 완료
- [x] spec 성공 기준 모두 충족 (`/history` 모달 화면 확인은 VERIFY에서 완료)
- [x] `npm run test:e2e`(60) → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` 통과
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 등급 계산 lib와 `RateBar` 색 경계 변경

**설명:**
- `src/lib/attendance-grade.ts`를 만든다: `GRADE_HIGH`·`GRADE_MID`, `AttendanceGrade` 타입, `attendanceGrade(rate)`, `gradeRank(grade)`.
- `RateBar.tsx`의 `tone`을 `v >= GRADE_HIGH ? teal : v >= GRADE_MID ? gold : stamp`로 바꾸고 머리 주석을 고친다.
- 이 변경으로 `/teachers`와 `/history` 명단 모달 기간 모드의 막대 색도 바뀐다(spec에서 확정).

**완료 기준:**
- [x] 새 파일 상단에 한국어 한 줄 주석
- [x] `RateBar`에 숫자 경계(82·22)가 직접 적혀 있지 않고 상수를 쓴다

**검증:**
- [x] `npx tsc --noEmit`, `npm run test:e2e` (기존 54개 통과)

**의존:** 없음
**예상 파일:** `src/lib/attendance-grade.ts`(신규), `src/components/registry/RateBar.tsx`
**규모:** S

#### 작업 2: 교적부 `출석등급` 컬럼 + E2E

**설명:**
- `RegistryTable.tsx`
  - `RegistryRow`에 `attGrade` 추가(학생의 학년 필드 `grade`와 헷갈리지 않게 이름을 다르게 둔다), `data` useMemo에서 `s.grade === "새친구" ? "새친구" : attendanceGrade(rate1y)`로 채운다.
  - `attendanceRate` 다음, `notes` 앞에 `{ id: "attendanceGrade", header: "출석등급", accessorKey: "attGrade" }` 추가. `sortingFn`은 `gradeRank` 비교, 가운데 정렬.
  - 셀은 `rates ? <GradeBadge …/> : "—"`. 배지는 같은 파일 안의 작은 컴포넌트로 둔다(다른 곳에서 안 씀).
  - 표 `min-w-[1180px]`이 부족하면 폭을 조금 늘린다.
- `tests/e2e/attendance-grade.spec.ts`
  - 경계값: 출석률 0·1·21·22·81·82·100% 학생 → 장결·하·하·중·중·상·상
  - 새친구 학생(출석률 100%) → `새친구`
  - rates 응답 실패(500) → 출석등급 셀이 `—`
  - `출석등급` 머리 클릭 → 상 → 중 → 하 → 장결 → 새친구 순
  - 컬럼 순서: `출석률(1년기준)` 바로 다음이 `출석등급`
  - 막대 색: 81% 행은 `bg-gold`, 82%는 `bg-teal`, 21%는 `bg-stamp`

**완료 기준:**
- [x] spec 시나리오 1~5가 E2E로 확인된다
- [x] 기존 `homeroom.spec`의 교적부 테스트가 그대로 통과한다

**검증:**
- [x] `npm run test:e2e`(60개 통과), `npx tsc --noEmit`
- [x] 구글 환경변수를 무효값으로 덮은 `next dev` + `page.route` 가짜 응답으로 360·1280px 화면 확인(스크린샷은 저장소 밖 임시 폴더)
- [x] 교적부는 데이터 훅·렌더 차단 분기를 건드리지 않는다(게이트 변경 없음)

- 메모(BUILD): 파일에 학년용 `gradeRank`가 이미 있어 lib 함수는 `attGradeRank`로 별칭 import. 표 폭(`min-w-[1180px]`)은 그대로 — 가로 스크롤 안에서 깨짐 없음. 경계 상수를 81로 바꾸면 E2E 3개가 실패하는 것을 확인(테스트가 실제로 잡음)

**의존:** 작업 1
**예상 파일:** `src/components/registry/RegistryTable.tsx`, `tests/e2e/attendance-grade.spec.ts`(신규)
**규모:** M

#### 작업 3: 문서 갱신

**설명:**
- `docs/architecture.md`: `/registry` 화면 설명, `RegistryTable.tsx`·`RateBar.tsx` 설명, `src/lib/attendance-grade.ts`, `tests/e2e/attendance-grade.spec.ts` 추가
- `docs/migration-progress.md`: "교적부 출석등급" 항목 추가
- `docs/context-notes.md` 맨 위: 비율 환산(82/22/1)·표시 출석률을 분모로 쓴 이유·새친구 예외·주수 표시 안 함·막대 색 전역 변경 근거
- spec 성공 기준 체크, plan 상태 갱신

**완료 기준:**
- [x] 실제 이름·연락처·시트 ID가 문서에 없다

**의존:** 작업 2
**예상 파일:** `docs/architecture.md`, `docs/migration-progress.md`, `docs/context-notes.md`, 이 폴더의 `spec.md`·`plan.md`
**규모:** S

## 위험과 대응

| 위험 | 대응 |
|---|---|
| `/history` 명단 모달(운영 화면)의 막대 색이 바뀌어 교사들이 낯설어함 | spec에서 확정한 변경. 같은 기준이라 "초록 = 상"으로 설명 가능. SHIP 문서에 변경 사실을 적는다 |
| rates가 늦게 도착할 때 등급이 초기값(장결)으로 남음 | 값을 `RegistryRow`에 합쳐 data 정체성이 바뀌게 하고, rates 없을 때 `—` E2E로 확인 |
| 출석률 분모(기록이 있는 날짜 수)가 "49주"와 다를 수 있음 | spec에서 확정한 동작. context-notes에 근거를 남긴다 |
| 표 폭이 늘어 휴대폰에서 가로 스크롤이 길어짐 | 배지를 짧게(1~3글자) 두고 360px 화면 확인 |

## 열린 질문

- 없음.

## 리뷰 결과 (2026-12-09, 대상 `ccb2e44..0cb8cd3`)

| # | 심각도 | 내용 | 처리 |
|---|---|---|---|
| 1 | 중요(리뷰어) | 출석률이 1년 롤링이라 분모가 52 근처에서 멈추면 40주 출석도 중이 된다 | 문서 보완 — 시트를 해마다 새로 만들어 분모는 올해 예배일을 넘지 않는다. 연말 분모 52면 상 43주·중 12주부터인 것은 비율 환산(사용자 결정)의 의도된 결과. context-notes에 기록 |
| 2 | 사소함 | 출석 기록 0건(`rates` 빈 객체)이면 학년 학생 전원이 장결 | 수용 — `—`로 고쳤다가 되돌림. 기록이 없으면 장결이 맞다(목사님 요청, 사용자 전달). E2E로 장결 표시를 고정 |
| 3 | 기존 문제 | 출석률 분모가 세션·교사·요일 구분 없이 기록 있는 날짜를 모두 센다 | 수용 — 일요일만 체크하는 운영 방침, 이번 범위 밖 |
| 4 | 사소함 | 출석률이 없을 때도 등급 정렬이 눌려 `—`뿐인 열에서 새친구 행만 움직인다 | 수정 — `enableSorting: !!rates` (응답 전·실패일 때만 끔) |
| 5 | 사소함 | 같은 등급 안에서 학년·반·이름 순서가 섞인다 | 수정 — 같은 등급은 출석률 높은 순 |
| 6 | 사소함 | `RateBar` 주석 "22%↓ stamp"가 코드(22%는 gold)와 다르다 | 수정 — "22% 미만 stamp" |
| 7 | 사소함 | `gradeRank`가 한 곳만 쓰는 래퍼라 별칭 import가 필요했다 | 수정 — `GRADE_RANK` 순위표를 직접 사용, 래퍼·별칭 제거 |

- 보안 점검(직접, `security-review` 스킬은 `origin/HEAD` 없음으로 실행 실패): 바뀐 소스는 화면 3파일, API·라우트·훅 변경 0줄, `innerHTML`·`eval`·`fetch`·환경변수·스토리지 추가 0건. security-checklist 4항목 이상 없음
- `simplify` 생략 — 변경이 작고 중복 지적은 7번으로 처리
- 재검증: E2E 63개(새 3개 — 정렬 버튼·같은 등급 순서는 수정 전 실패 확인, 기록 0건은 2번 되돌린 뒤 장결 기대로 변경)·tsc·verify-notes-lib·build·verify-local-only-routes 통과, 교적부 360·1280px 화면 다시 확인(머리 크기·배지 변화 없음)
