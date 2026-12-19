# 구현 계획: 출석 현황 선생님 포함 여부 체크박스

- spec: ./spec.md
- 상태: 완료

## 개요 (Context)

출석 현황 조회(`/history`)는 학생과 선생님을 합쳐 집계해서, 학생만의 인원·평균을 보려면 선생님 수를 머릿속으로 빼야 한다. 예배 줄 오른쪽에 `선생님 포함` 체크박스(기본 체크, 기억 안 함)를 두고, 해제하면 요약·추이 차트·개근/결석 배지와 명단·선생님 카드에서 교사를 뺀다. 서버·API·시트는 바꾸지 않는다. 사용 안내 2단계에 ④ 문구와 새 캡처를 더한다.

## 설계 결정

1. **거르는 곳은 `src/app/history/page.tsx` 한 곳이다.** `const [includeTeachers, setIncludeTeachers] = useState(true)`를 두고, `rosterMembers`(page.tsx:80-94)에 교사를 넣을지만 이 값으로 정한다. `total`·`attended`, `buildRangeStats`의 명단 id(→ `weeklyTotals`·`serviceDates`), `listedMembers`(→ `AttendanceHighlights`·`WeeklyTrendChart`의 "명단 N명 기준")가 모두 `rosterMembers`에서 나오므로 따로 고칠 곳이 없다.
   - 동인: 바꾸는 곳 최소화, 기본값(포함)에서 기존 숫자와 완전히 같을 것
   - 버린 안: `buildRangeStats`·`averageTarget`에 옵션 인자 추가. 같은 결과에 순수 함수 시그니처만 늘어난다
2. **선생님 카드는 그룹 함수에 빈 교사 배열을 넘겨 없앤다.** (BUILD에서 고침, 2026-12-19) `rosterMembers`와 `groupStudentsAndTeachers`(src/lib/group-members.ts:69)가 같은 `teachers`(해제면 `[]`)를 쓴다.
   - 처음 계획은 교사를 계속 넘기고 결과에서 `key === "teachers"`만 거르는 것이었다. 담임·부담임 칩을 지키려는 이유였는데, `/history` 차트(`src/components/history/GroupAttendanceChart.tsx`)는 `homeroom`·`newFamilyTeachers`를 그리지 않는다(칩은 메인·`/members`만). 지킬 것이 없어 더 단순하고 키 문자열에 묶이지 않는 쪽으로 바꿨다
   - 버린 안: 그룹 함수에 `includeTeachers` 인자 추가. 라이브러리 함수를 이 화면 옵션 때문에 바꿀 이유가 없다
3. **선생님만 기록된 주는 해제 시 분모에서 빠진다(spec 확정).** `buildRangeStats`가 명단 id 기록이 없는 주를 건너뛰는 기존 동작(src/lib/attendance-range.ts:86-87) 그대로다. 코드 추가 없음, e2e로 확인만 한다.
4. **컨트롤은 네이티브 `<input type="checkbox">`를 `label`로 감싼다.** 색은 기존 토큰(`accent-ink` 등 ink/paper)만 쓴다. 오전·오후 버튼 묶음은 `flex-1 max-w-72`(page.tsx:218)로 남는 폭을 다 채우던 것을 버튼 고정 폭으로 바꾸고, 그 오른쪽에 체크박스를 둔다. 체크박스는 버튼 묶음 div **바깥**에 둔다 — 사용 안내 캡처의 ③ 표시가 `"text": "오전", "up": 1`(guide/pages/shots.json:366)로 버튼 묶음을 잡기 때문이다. label 터치 영역은 44px 이상으로 하되, 줄 높이가 커지지 않게 음수 세로 여백으로 맞춘다(BUILD에서 측정해 결정).
   - 버린 안: 포함/제외 두 버튼 토글(모바일 폭 부족, DEFINE에서 버림)

## 작업 목록

### 1단계: 화면 기능
- [x] 작업 1: 체크박스와 1주 조회 필터
- [x] 작업 2: 기간 조회 검증

### 체크포인트: 화면 기능
- [x] `npm run test:e2e` → `npx tsc --noEmit` 통과
- [x] 360·390px에서 예배 줄 한 줄·가로 넘침 없음을 숫자로 보고하고 사용자 확인

### 2단계: 사용 안내와 문서
- [x] 작업 3: 사용 안내 문구와 캡처
  - 31~35 다섯 장을 다시 찍었다(32~35도 조회 카드가 보이거나 창 뒤에 깔림). 촬영 기준일이 가짜 시계의 최근 일요일(12-13)로 바뀌어 숫자도 달라졌다
- [x] 작업 4: 문서 갱신
  - architecture.md는 화면 표 `/history` 행과 함께 `tests/e2e/` 목록에도 새 spec을 적었다

### 체크포인트: 완료
- [x] `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` 통과 (verify.md)
- [x] spec 성공 기준 모두 충족
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 체크박스와 1주 조회 필터

**설명:** `/history` 예배 줄에 `선생님 포함` 체크박스를 넣고(기본 체크), 해제하면 `rosterMembers`와 그룹 함수에 넘기는 교사를 빈 배열로 한다. 실패하는 e2e를 먼저 쓴다(새 파일 `tests/e2e/history-teachers.spec.ts`, `page.route` 가짜 응답 — `absentees.spec.ts:83-91`의 `openHistory` 패턴. 교사는 담임 반 배정이 있는 학년교사 1명 이상 + 다른 팀 1명).

**완료 기준:**
- [x] 처음 들어가면 체크되어 있고 기존 e2e(`absentees.spec.ts`·`christmas.spec.ts`의 `/history`)가 그대로 통과한다
- [x] 해제하면 1주 조회 상단 전체가 학생 수만 세고 "선생님" 카드가 없다 (담임 칩 조건은 `/history`에 칩이 없어 뺐다 — 결정 2)
- [x] 해제 상태가 오전↔오후·날짜 변경 뒤에도 유지된다

**검증:**
- [x] `npx playwright test tests/e2e/history-teachers.spec.ts` 후 `npm run test:e2e`
- [x] 수동 확인: 무효값 구글 환경변수로 띄운 `next dev` + `page.route` 가짜 응답으로 360·390·768·1024·1280px에서 조회 카드 캡처(저장소 밖 임시 폴더), `scrollWidth > innerWidth` 거짓, 체크박스 label 높이·너비 44px 이상
  - 별도 `next dev` 대신 e2e 서버(무효값 환경변수, 포트 3200)에 임시 Playwright spec으로 쟀다. 결과는 verify.md

**의존:** 없음

**예상 파일:**
- `src/app/history/page.tsx`
- `tests/e2e/history-teachers.spec.ts` (신규)

**규모:** S

#### 작업 2: 기간 조회 검증

**설명:** 4주 조회에서 해제했을 때 추이 차트 주별 인원, 개근·부분 출석·결석 배지 수와 명단 모달, "N주 중 M주 예배"가 학생 기준인지 e2e로 확인한다. 가짜 기록에 선생님만 출석한 주를 하나 넣어 M이 줄어드는지 본다. 작업 1의 필터로 이미 동작해야 하며, 틀리면 원인을 고친다.

**완료 기준:**
- [x] 해제하면 배지 수 합이 학생 수와 같고 결석 명단 모달에 선생님 이름이 없다
- [x] 선생님만 기록된 주가 있으면 해제 시 "M주 예배"의 M이 1 줄고, 포함 시에는 기존 값이다
- [x] 추이 차트 "명단 N명 기준"의 N이 학생 수다

**검증:**
- [x] `npx playwright test tests/e2e/history-teachers.spec.ts` 후 `npm run test:e2e`, `npx tsc --noEmit`
- [x] 수동 확인: 해당 없음(e2e로 대체)

**의존:** 작업 1

**예상 파일:**
- `tests/e2e/history-teachers.spec.ts`

**규모:** XS

#### 작업 3: 사용 안내 문구와 캡처

**설명:** `src/app/guide/page.tsx` "출석현황 보기" 2단계(389-399행)에 확정 문구를 더한다 — 본문 `④ 학생만 보고 싶으면 선생님 포함 체크를 풀어요.`, hint `다른 화면에 다녀오면 다시 선생님 포함으로 돌아와요.` 기존 hint(성탄절)와 함께 둔다. 제목 `날짜·기간·예배`와 캡처 alt에도 체크박스를 반영한다. `guide/pages/shots.json`의 `31-history-week`에 ④ 표시(체크박스 label)를 더하고, `guide/README.md` 절차(무효값 `next dev -p 3100` → `capture.mjs` → `compose.mjs`)로 `31-history-week`을 다시 찍는다. `32`~`35` 출석현황 캡처는 원본에 조회 카드가 보이면 함께 다시 찍는다.

**완료 기준:**
- [x] 2단계에 ④ 문장과 hint가 있고, `guide.spec.ts`가 통과한다
- [x] `public/guide/31-history-week.png`에 체크박스와 ④ 표시가 보이고 ③ 표시가 오전·오후 버튼 묶음에 그대로 있다
- [x] 다시 찍은 캡처의 이름이 모두 `guide/mock/data.json`의 가짜 이름이다

**검증:**
- [x] `npx playwright test tests/e2e/guide.spec.ts`
- [x] 수동 확인: 완성본 PNG를 열어 표시 위치·가짜 데이터 확인, 촬영 서버 로그에 사전 점검 외 `/api` 요청이 없음

**의존:** 작업 1

**예상 파일:**
- `src/app/guide/page.tsx`
- `guide/pages/shots.json`
- `public/guide/31-history-week.png` (+ 조회 카드가 찍힌 `3x-history-*.png`)

**규모:** S

#### 작업 4: 문서 갱신

**설명:** `docs/architecture.md` 화면 표 `/history` 행(217행)에 선생님 포함 체크박스(기본 포함, 기억 안 함, 해제 시 교사 제외·학생 기준 분모)를 적는다. `docs/migration-progress.md`·`docs/context-notes.md`는 SHIP 의무에서 쓰되, 결정 1~3의 판단 근거를 context-notes 초안으로 이 작업에서 준비한다.

**완료 기준:**
- [x] architecture.md `/history` 설명이 새 동작과 맞다
- [x] context-notes에 결정 2(그룹 함수에 빈 교사 배열을 넘기는 이유)·결정 3(선생님만 기록된 주) 근거가 있다

**검증:**
- [x] 수동 확인: 문서 diff 읽기, 실제 이름·시트 ID 없음

**의존:** 작업 1~3

**예상 파일:**
- `docs/architecture.md`
- `docs/context-notes.md`

**규모:** XS

## 위험과 대응

| 위험 | 영향 | 대응 |
|------|------|------|
| 기본값(포함)에서 숫자가 미세하게 달라짐 | 중 | `useState(true)`이고 포함일 때 `rosterMembers`·`groups` 계산식이 지금과 같다. 기존 `absentees.spec.ts`의 4주 평균·배지 숫자 검사가 그대로 통과하는지로 확인 |
| 체크박스로 모바일 예배 줄이 두 줄로 접힘 | 중 | 작업 1 검증에서 360·390px 줄 높이·`scrollWidth`를 재고, 넘치면 버튼 폭·간격을 줄인다 |
| 캡처 재촬영 시 실시트 접속 | 상 | README 절차대로 무효값 환경변수 서버(3100)만 쓰고, 촬영 스크립트의 200 응답 차단 점검을 그대로 둔다. 평소 dev 서버(3000)는 쓰지 않는다 |
| 캡처 도구(agent-browser) 미설치 | 하 | 작업 3 시작 때 확인하고, 없으면 사용자에게 설치 여부를 묻는다 |

## 검토 기록
- 반론: "그룹 결과에서 키로 빼기"는 group-members 내부 키에 묶인다 → BUILD에서 `/history`에 담임 칩이 없음을 확인하고 빈 교사 배열을 넘기는 방식으로 바꿨다(결정 2). 맞바꾸는 것: 해제 시 분모 주 수가 포함 때와 달라질 수 있음(spec에서 학생 기준으로 확정).
- 고친 것: 체크박스를 버튼 묶음 div 밖에 두는 조건을 넣었다(캡처 ③ 표시가 `up: 1`로 그 div를 잡음). 문서 작업을 SHIP 의무와 나눠 architecture.md만 BUILD에서 고치도록 했다.
- 남긴 것: 없음

## 리뷰 결과 (2026-12-19)

범위: `7e427df..d8be233`. `code-review`(medium)·보안 점검·UI 리뷰·`docs/security-checklist.md` 매 커밋 전 확인 4항목.

| # | 심각도 | 내용 | 결정 |
|---|---|---|---|
| 1 | 상 | verify.md 스크린샷 경로에 Windows 계정 이름(실명)이 들어갔다 — 공개 저장소 실명 금지 위반 | 고침: 경로를 `(세션 임시 폴더)/…`로. 기록에서 지우려면 push 전 `d8be233`에 amend(사용자) |
| 2 | 하 | 선생님 포함을 풀어도 💡 안내가 "해당 반·교사 명단"이라고 한다 | 고침: 풀면 "해당 반 명단". `history-teachers.spec.ts`에 검사 추가(먼저 실패 확인) |
| 3 | 하(기존) | 조회 카드의 화살표 32px·날짜/기간 select 37px·오전/오후 높이 34px가 44px 미만 | 수용 — 기능 전부터 있던 크기. 후속 과제로 |

- 보안: API·인증 변경 없음, `.env*`·`legacy-gas.json` 없음, 실명 외 개인정보·키·시트 주소 없음. `security-review` 스킬은 `origin/HEAD`가 없어 실행되지 않아 직접 점검했다
- UI: 반응형·상태·접근성·일관성 통과, 문구 #2, 조작 안전 해당 없음(시트에 쓰지 않는 조회용)
- 수정 후 다시 실행: `npm run test:e2e` 172 passed, `npx tsc --noEmit` 통과, `npm run build` exit 0, `verify-local-only-routes` 통과, 추적 파일 실명 0건

## SHIP (2026-12-19)
- deploy-gate GO (`e02a1ab`): 배포 델타 dev 8커밋, `main` 내용은 `7e427df`와 같음(차이는 머지 커밋뿐), package 변경 없음. E2E 172개·tsc·build·verify-local-only-routes는 같은 트리에서 REVIEW 수정 후 통과, 클라이언트 번들 34개 비밀값 0건, 운영 의존성 취약점 31건은 모두 기존
- REVIEW #1 후속: 실명이 든 커밋(`d8be233`)과 수정 커밋을 push 전 `e02a1ab` 하나로 합쳐 기록에서 지웠다(사용자 요청)

## 열린 질문
- 없음
