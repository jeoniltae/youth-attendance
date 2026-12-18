# 구현 계획: 장기결석자(장결자) 관리

- spec: ./spec.md
- 상태: 리뷰 완료
- 후속 단계(5단계) 추가: 2026-12-18. 1~4단계는 리뷰까지 마쳤다(`aa4c8c2`). 5단계의 리뷰 범위는 `aa4c8c2..HEAD`다

> BUILD 첫 동작: 이 내용을 `docs/plans/2026-12-16-long-absentees/plan.md`로 옮긴다. 이어서 spec의 "이름 검색 '장결' 표시"를 "표시 없이 학년·반만"으로 고친다(2026-12-16 사용자 결정. 메인은 학생도 직접 쓰는 화면이라 본인이 보게 된다). 고칠 곳은 시나리오 3, 영향 범위의 `/`, 성공 기준의 이름 검색 항목이다.

## 개요 (Context)

총무팀 회의에서 장결자 때문에 메인 출석률이 낮아 보인다는 의견이 나왔다. 장결자를 출석률과 명단에서 빼고, 관리자 전용 `/absentees` 화면에서 따로 관리한다. 가장 중요한 조건은 **주일 출석체크가 막히거나 학생이 조용히 사라지지 않는 것**이다. 장결자가 없으면 모든 숫자가 지금과 같아야 한다.

## 설계 결정

1. **규칙은 `src/lib/absence.ts` 한 곳에 둔다.** 다른 파일을 import하지 않는 순수 함수다. `attendance-count.ts`의 `isSundayDate`가 필요한 집계(작업 7)만 별도 파일 `absence-overview.ts`에 둔다.
   - `absentSinceOf(row)`: `장결지정일`이 실제 있는 `YYYY-MM-DD` 날짜면 그 값, 아니면 `""`
   - `isCounted(absentSince, date, attended)`: `!absentSince || date < absentSince || attended`
   - 동인: 화면마다 숫자가 같을 것, Node로 바로 검사할 수 있을 것
   - 버린 안: API마다 조건 쓰기. 여섯 곳이 조금씩 달라진다
2. **`/api/roster`는 장결자도 내려주고 화면이 거른다.** 필드는 `absentSince`만 늘린다.
   - 동인: 장결자도 검색·체크할 수 있을 것, `/history`가 날짜마다 대상을 다시 판단할 것
   - 버린 안: 서버에서 빼기. 검색과 지난 기간 계산을 할 수 없다
3. **지정·해제는 전용 API `PUT /api/students/[id]/absence`로 한다.** 본문은 `{ absent, class? }`이고 지정일은 서버가 `mostRecentServiceDate()`로 정한다.
   - 칸 위치는 1행 머리글로 찾는다. `장결지정일`이 없으면 409. 반과 지정일을 함께 바꿀 때는 요청 1번으로 쓴다.
   - 이미 장결이면 기존 지정일을 지킨다(두 번 눌러도 날짜가 바뀌지 않는다).
   - 버린 안: 기존 학생 저장에 열 추가. 열기 전 값으로 덮어써 지정일이 지워질 수 있다. 지금 `studentToRow`는 A~O 15칸만 써서 P열을 건드리지 않는다(`src/app/api/students/route.ts`).
4. **`/history` 분모는 사람마다 대상 주 수를 더해 낸다.** `buildRangeStats`가 `targetCounts`(id → 대상 주 수)를 함께 돌려준다. 하루 보기는 대상자마다 1이다. 장결자가 없으면 `인원 × 주 수`라 지금과 같다.
   - 기간 명단에서 뺄 사람은 `hiddenIds`(`absentSince <= 기간 마지막 날`)로 따로 넘긴다. 차트 숫자에는 들어가고 명단에만 안 나온다.
5. **`/api/absences`는 집계 값만 준다.** `{ serviceWeeks, stats: { [id]: { lastDate, missedWeeks, attendedSince, recent } }, candidateIds }`. 이름·비고는 관리자 화면이 이미 쓰는 `/api/students`에서 읽어 합친다.
   - 버린 안: 학생 정보까지 내려주기. 개인정보를 주는 API가 하나 더 생긴다
6. **결석 주 수와 후보는 오늘을 빼고 센다.** 주일 아침 첫 체크가 들어오는 순간, 아직 체크하지 않은 모두가 결석으로 세어져 후보가 갑자기 늘기 때문이다. 오늘 출석은 출석으로 인정한다.
7. **다른 화면의 캐시는 지운다.** 지정·해제·저장 뒤 `["roster"]`·`["birthdays"]`·`["stats"]`·`["notes-summary"]`·`["absences"]`·`["students"]` 중 쓰지 않는 것은 `removeQueries({ type: "inactive" })`, 보고 있는 것은 `invalidateQueries`로 새로 받는다.
   - 버린 안: 무효화만 하기. 이동 직후 옛 명단이 잠깐 보인다
8. **지정과 해제 모두 확인 창을 거친다.** 해제하면 지정일이 지워지고, 다시 지정해도 날짜가 달라져 지난 출석률이 바뀐다. 반이 없는 1~3학년은 이 창에서 지금 있는 반 중 하나를 고른다.
9. **같은 이름 알림은 서버가 확인한다.** `POST /api/students`가 같은 이름의 장결자를 찾으면 409와 소속(세션·학년·반)을 주고, `allowSameName: true`면 등록한다. 화면은 한 세션 명단만 갖고 있어 반대 세션을 볼 수 없다.
10. **(5단계) 일괄 지정·해제는 `PUT /api/absences` 한 번으로 한다.** 본문은 `{ ids, absent }`이고, 서버가 시트를 한 번 읽고 바꿀 칸을 모아 `values.batchUpdate` 한 번으로 쓴다. 첫 줄은 `requireRole(request, ['admin'])`.
    - 응답은 `{ updated, skipped, notFound }`(id 목록)다. 이미 장결인 학생은 지정일을 지킨다(결정 3과 같음). 반이 없는 1~3학년은 해제하지 않고 `skipped`에 넣는다. 그사이 지워진 학생은 `notFound`에 넣고 나머지는 처리한다.
    - `ids`는 비어 있지 않은 문자열 배열이어야 하고 500개까지 받는다. 아니면 400. 같은 id가 여러 번 오면 한 번만 처리한다. 머리글이 없으면 409이고 아무 칸도 쓰지 않는다.
    - 동인: 30명을 한 명씩 보내면 시트 쓰기 한도(분당 요청 수)를 금방 쓰고, 중간에 실패하면 일부만 바뀐다. `values.batchUpdate`는 전부 쓰거나 하나도 쓰지 않아 일부만 바뀌는 일이 없다.
    - 버린 안: 화면에서 기존 API를 여러 번 부르기. 위 문제 그대로다. `/api/students/absence` 새 폴더는 `[id]` 경로와 헷갈려 집계 API 파일에 `PUT`을 더한다.
    - 행 밀림 위험(사전 부검 3번)은 한 명 지정과 같아 받아들인다.
11. **(5단계) 반이 없는 학생은 일괄 해제에서 뺀다.** 확인 창에서 미리 알린다.
    - 반 없는 학생 한 명만 골랐으면 기존 `AbsenceDialog`(반 고르기)를 연다.
    - 반 없는 학생만 여럿 골랐으면 해제 버튼 없이 "학생마다 해제 버튼을 눌러 주세요"라고 안내한다.
    - 섞여 있으면 반이 있는 학생만 해제하고, 뺀 이름을 창과 결과 문구에 적는다.
    - 동인: 학생마다 돌아갈 반이 다르다. 한 창에서 반을 여러 개 고르게 하면 실수하기 쉽다.
12. **(5단계) 선택은 화면 상태로만 두고, 지금 탭 목록에 있는 id만 센다.** 탭을 바꾸면 비운다. 오전·오후를 바꾸면 화면이 `key={session}`으로 다시 마운트되어 저절로 비워진다(`src/app/absentees/page.tsx`). 30초마다 명단이 새로 와서 고른 학생이 목록에서 사라지면 선택에서도 빠진다(목록과 겹치는 id만 쓴다).
    - 선택 막대: PC(`lg` 이상)는 이미 위에 붙어 있는 탭 줄과 **같은 sticky 칸 안**에 둬 겹치지 않게 한다. 고르기 전에는 같은 자리에 안내 문구를 둬 표가 밀리지 않는다. 후보 탭의 기존 설명 문구("주일 12번을 연속으로 결석한 학생입니다…")와 이 안내는 한 줄로 합친다. 휴대폰·태블릿은 화면 아래에 고정하고, 아이폰 홈 막대에 가리지 않게 `env(safe-area-inset-bottom)`만큼 아래 여백을 더한다.
    - 목록이 0명이면 전체 선택 칸과 선택 막대를 그리지 않는다.
    - 확인 창은 모든 화면 크기에서 기존 공용 `Dialog`(가운데 창)를 쓴다. 한 명용 `AbsenceDialog`와 모양을 맞춘다. 시안의 휴대폰 하단 시트는 쓰지 않는다(2026-12-18 사용자 결정).
    - 확인 창의 이름은 8명까지 보여 주고 나머지는 `외 n명 모두 보기`로 펼친다.
    - 결과 문구: 탭 아래에 한 줄(`role="status"`)로 띄우고, 다시 체크하거나 탭을 바꾸면 지운다. 처리가 끝나면 선택 막대가 사라지므로 포커스를 결과 문구로 옮긴다.
    - 시안: [장결자 일괄 선택 시안](https://claude.ai/artifact/3Ac1asmGC9PcrUTE84Ki6r) (2026-12-18 사용자 확인)
    - 버린 안: PC Shift 범위 선택, 일괄 지정 되돌리기, 다시 출석 알림의 `모두 해제`(2026-12-18 사용자 결정으로 넣지 않음)

## 작업 목록

### 1단계: 기반과 메인
- [x] 작업 1: 장결 규칙과 검사 스크립트
- [x] 작업 2: 지정·해제 API
- [x] 작업 3: 메인 출석체크

### 체크포인트: 기반과 메인
- [x] `verify-absence`·`verify-service-dates`·`verify-name-search`·`tsc`·기존 E2E 통과
- [x] 장결자가 없을 때 메인 숫자가 그대로임을 보고하고 사용자 확인

### 2단계: 다른 화면의 집계
- [x] 작업 4: 출석현황
- [x] 작업 5: 1년 통계와 생일자
- [x] 작업 6: 말씀노트 체크와 시상

### 체크포인트: 집계
- [x] 같은 날 메인과 출석현황 인원이 같음
- [x] 사용자 확인 (단계 보고 뒤 커밋하고 다음 단계를 요청함)

### 3단계: 장결자 관리
- [x] 작업 7: 장결 집계 API
- [x] 작업 8: 장결자 화면 조회
  - VERIFY에서 고침(2026-12-17): 이름 버튼 너비가 38~43px라 최소 44px로 늘렸다. 함께 `gates.spec.ts`의 30분 자동 로그아웃 테스트 제한 시간을 90초로 늘렸다(병렬 실행에서 30초 초과)
- [x] 작업 9: 지정·해제 동작
- [x] 작업 10: 학생 관리 연결
- [x] 작업 11: 같은 이름 알림

### 체크포인트: 장결자 관리
- [x] 후보 지정 → 메인에서 사라짐 → 출석 체크 → 알림 → 해제가 이어짐
- [x] 사용자 확인 (단계 보고 뒤 커밋하고 다음 단계를 요청함)

### 4단계: 안내와 문서
- [x] 작업 12: 사용 안내
- [x] 작업 13: 프로젝트 문서와 시트 점검 스크립트

### 체크포인트: 완료
- [x] spec 성공 기준 충족(사람이 할 확인 제외)
- [x] REVIEW 준비됨

### 5단계: 표 정렬과 일괄 선택 (2026-12-18 추가)
- [x] 작업 14: PC 표 가운데 정렬
- [x] 작업 15: 일괄 지정·해제 API
- [x] 작업 16: 체크박스와 선택 막대
- [x] 작업 17: 일괄 확인 창과 연결
- [x] 작업 18: 사용 안내와 문서

### 체크포인트: 표 정렬과 일괄 선택
- [x] 후보 여러 명 선택 → 한 번에 지정 → 장결자 탭에서 여러 명 선택 → 한 번에 해제가 이어진다. 시트 쓰기 요청은 한 번이다
- [x] 한 명씩 지정·해제, 이름 눌러 수정, 다시 출석 알림의 해제가 전과 같다(기존 E2E 통과)
- [x] 360·390·768·1024·1280px에서 가로 넘침 없음, 새 버튼·체크 칸 44px 이상
- [x] 사용자 확인 (BUILD 보고 뒤 커밋하고 VERIFY를 요청함)

## 작업 상세

#### 작업 1: 장결 규칙과 검사 스크립트

**설명:** 설계 결정 1의 함수를 만들고, 시트 없이 도는 `scripts/verify-absence.mjs`를 만든다. `verify-service-dates.mjs`의 `registerHooks` 방식을 따르고 진짜 `sheets.ts`를 읽으면 실패하게 한다. (BUILD에서 변경: 쓰는 칸 주소까지 확인하려고 `sheets.ts`는 그대로 실행하고 `googleapis`를 메모리 시트로 바꿨다. 진짜 `googleapis`를 읽으면 실패한다) 이후 서버 작업이 이 파일에 검사를 더한다.

**완료 기준:**
- [x] 지정일 전날·당일·다음 주와 출석 여부 조합이 spec 규칙과 같다
- [x] 빈 값, `2026/12/13`, `2026-13-40`, 열 없음은 모두 장결이 아니다

**검증:**
- [x] `node scripts/verify-absence.mjs`

**의존:** 없음 / **예상 파일:** `src/lib/absence.ts`, `scripts/verify-absence.mjs` / **규모:** S

#### 작업 2: 지정·해제 API

**설명:** `PUT /api/students/[id]/absence`를 만든다. 첫 줄은 `requireRole(request, ['admin'])`. `sheets.ts`에 머리글 이름으로 한 행의 칸만 쓰는 `updateCells`를 더한다(`readHeaderRow` 재사용). `Student`에 선택 필드 `absentSince`를 더하고 `GET /api/students`가 내려준다.

**완료 기준:**
- [x] 지정하면 그 행의 `장결지정일` 한 칸만, 해제하면 그 칸(반을 골랐으면 `Class`도)만 쓴다. 2026-12-16에 지정하면 `2026-12-13`이다
- [x] 머리글이 없으면 409, 없는 학생은 404, 반이 없는 1~3학년을 반 없이 해제하면 400이고 아무 칸도 쓰지 않는다. 새친구는 반 없이 해제된다
- [x] 인증 없이 401이다

**검증:**
- [x] `node scripts/verify-absence.mjs` (실제 라우트 + 가짜 시트가 쓰기 내역을 기록). 학생 저장 값이 15칸인 것도 고정
- [x] `npx playwright test tests/e2e/api-auth.spec.ts`

**의존:** 1 / **예상 파일:** `src/app/api/students/[id]/absence/route.ts`, `src/lib/sheets.ts`, `src/app/api/students/route.ts`, `src/types/index.ts`, 검사 2개 / **규모:** M

#### 작업 3: 메인 출석체크

**설명:** `toRosterStudent`에 `absentSince`를 더한다. `src/app/page.tsx`는 지정일이 `date`보다 뒤거나 장결이 아닌 학생만 묶고, 나머지 장결자는 검색 대상 끝에 더한다. 전체 인원은 묶음 인원 + 오늘 출석한 장결자다. 출석 인원과 `memberLookup`은 전체 명단을 쓰므로 그대로 둔다.

**완료 기준:**
- [x] 장결자가 묶음·"확인 필요"·전체 인원에 없고, 장결자가 없는 데이터의 숫자는 지금과 같다
- [x] 검색하면 다른 학생과 똑같이 학년·반만 보인다(반이 없으면 학년만). "장결" 글자는 없다
- [x] 검색으로 체크하면 전체와 출석이 1씩 늘고, 취소하면 돌아온다

**검증:**
- [x] `npx playwright test tests/e2e/absentees.spec.ts tests/e2e/attendance.spec.ts tests/e2e/name-search.spec.ts`
- [x] `node scripts/verify-name-search.mjs`

**의존:** 1 / **예상 파일:** `src/lib/member-rows.ts`, `src/types/index.ts`, `src/lib/name-search.ts`, `src/app/page.tsx`, `tests/e2e/absentees.spec.ts` / **규모:** M

#### 작업 4: 출석현황

**설명:** 설계 결정 4를 적용한다. `group-members.ts`는 반이 없는 장결자를 "확인 필요" 대신 그 학년의 마지막 "반 미배정" 줄에 넣는다. 추이 차트 머리의 명단 인원은 대상 인원의 주 평균을 쓴다.

**완료 기준:**
- [x] 장결자가 없는 데이터의 평균·차트·개근/부분/결석 결과가 고치기 전 값과 같다(고치기 전에 기대값을 적어 둔다)
- [x] 4주 중 3주째에 지정된 결석 학생은 전체 합에 2주만 들어가고, 네 명단(개근·부분·결석·반별)에 없다
- [x] 하루 보기에서 출석한 장결자는 반별 출석 명단에 나오고, 전체·출석 인원이 메인과 같다

**검증:**
- [x] `node scripts/verify-service-dates.mjs`, `node scripts/verify-absence.mjs`
- [x] `npx playwright test tests/e2e/absentees.spec.ts tests/e2e/christmas.spec.ts`

**의존:** 1, 3 / **예상 파일:** `src/lib/attendance-range.ts`, `src/lib/group-members.ts`, `src/app/history/page.tsx`, `src/components/history/GroupAttendanceChart.tsx`, 검사 / **규모:** M

#### 작업 5: 1년 통계와 생일자

**설명:** `/api/stats`의 학년별·전체 분모를 `인원 × 주 수`에서 학생별 대상 주의 합으로 바꾼다. 화면에 "n명"으로 나오는 `count`는 지금 장결이 아닌 인원이다. `/api/birthdays`는 현재 장결자를 뺀다.

**완료 기준:**
- [x] 장결자가 없으면 두 API의 결과가 고치기 전과 같다
- [x] 지정일 전 주와 출석한 주만 분모에 들어가고, 해제하면 원래 값이 된다
- [x] 생일자 응답에 장결자가 없다

**검증:**
- [x] `node scripts/verify-service-dates.mjs`(기존 기대값 그대로 통과), `node scripts/verify-absence.mjs`

**의존:** 1 / **예상 파일:** `src/app/api/stats/route.ts`, `src/app/api/birthdays/route.ts`, `scripts/verify-absence.mjs` / **규모:** S

#### 작업 6: 말씀노트 체크와 시상

**설명:** `/api/notes/class` GET은 그날 대상이거나 이미 작성된 학생만 준다. 토큰으로 반을 찾는 단계는 장결자를 포함한 전체 학생을 그대로 쓴다. `/api/notes/summary`는 기수 안이나 그 전에 지정된 학생을 빼되 12회 이상이면 남긴다. 기준 12는 `NotesSummaryList.tsx`의 `AWARD_COUNT`를 `src/lib/notes-period.ts`로 옮겨 함께 쓴다.

**완료 기준:**
- [x] 지정일 전 날짜에는 보이고, 그 뒤에는 출석했거나 이미 체크된 날에만 보인다
- [x] 반 전체가 장결이어도 200과 빈 명단이 온다
- [x] 시상: 기수 중 지정 11회는 없고 12회는 있으며, 기수가 끝난 뒤 지정된 학생은 있다

**검증:**
- [x] `node scripts/verify-absence.mjs`, `node scripts/verify-notes-lib.mjs`
- [x] `npx playwright test tests/e2e/notes.spec.ts`

**의존:** 1 / **예상 파일:** `src/app/api/notes/class/route.ts`, `src/app/api/notes/summary/route.ts`, `src/lib/notes-period.ts`, `src/components/notes/NotesSummaryList.tsx` / **규모:** M

#### 작업 7: 장결 집계 API

**설명:** 순수 함수 `buildAbsenceOverview(students, attendance, today)`와 `GET /api/absences?session=`(admin)을 만든다. 예배가 있던 주일은 두 세션을 합쳐 기록이 있는 올해 일요일이고, 오늘은 뺀다(설계 결정 6). `readSheets`로 한 번에 읽는다.

**완료 기준:**
- [x] 주일 12번 연속 결석은 후보, 11번은 아니다. 평일 성탄절 기록을 더해도 같고, 예배 주일이 12번 미만이면 후보가 없다
- [x] 주일 오전에 한 명만 체크된 상태에서도 후보가 전날과 같다
- [x] `recent`는 지정일 이후 출석했고 마지막 출석이 최근 예배 주일 4번 안일 때만 참이다. 기록이 0건이어도 오류가 없다

**검증:**
- [x] `node scripts/verify-absence.mjs`, `npx playwright test tests/e2e/api-auth.spec.ts`

**의존:** 1 / **예상 파일:** `src/lib/absence-overview.ts`, `src/app/api/absences/route.ts`, 검사 2개 / **규모:** S

#### 작업 8: 장결자 화면 조회

**설명:** 시안 A-2대로 `/absentees`를 만든다. 알림 상자, 고정 탭, PC 표, 휴대폰 목록이다. 기존 색 토큰과 `AuthGateModal`·`useAuthGate("admin")`·`useStudents`·`useTeachers`·`homeroomLabel`을 쓴다. 인증 전에는 본문을 마운트하지 않는다(`/notes/summary`와 같은 방식).

**완료 기준:**
- [x] 두 탭의 인원수가 목록과 같고, 내려도 탭이 위에 남으며, 알림은 두 탭 모두에서 보인다
- [x] 알림이 0·1·3·4명일 때 spec 모양이고, 4명이면 "1명 더 보기"로 펼쳐진다
- [x] 올해 출석이 없는 장결자와 반 없는 장결자, 후보가 비어 있는 이유가 spec대로 나온다. `/members`를 거쳐 들어와도 인증 전에는 이름과 숫자가 없다

**검증:**
- [x] `npx playwright test tests/e2e/absentees.spec.ts tests/e2e/gates.spec.ts`
- [x] VERIFY에서 360·390·768·1024·1280px의 넘침과 44px 터치 크기 확인

**의존:** 7 / **예상 파일:** `src/app/absentees/page.tsx`, `src/components/absentees/AbsenteeBoard.tsx`, `src/components/absentees/ReturnedNotice.tsx`, `src/hooks/useAbsences.ts`, `src/api/absences.ts` / **규모:** M

#### 작업 9: 지정·해제 동작

**설명:** 확인 창 `AbsenceDialog`를 만들어 장결자 화면의 버튼에 붙인다. `useStudents`에 `setAbsence`와 설계 결정 7의 캐시 정리를 더한다.

**완료 기준:**
- [x] 지정·해제 뒤 새로고침 없이 두 탭의 인원수가 바뀐다
- [x] 반 없는 1~3학년은 반을 골라야 해제 버튼이 눌리고, 새친구는 바로 해제된다
- [x] 409·네트워크 오류면 창 안에 이유가 나오고 목록은 그대로다

**검증:**
- [x] `npx playwright test tests/e2e/absentees.spec.ts` (메인을 먼저 본 뒤 지정하고 돌아가 이름이 한 번도 보이지 않는지 포함)

**의존:** 2, 8 / **예상 파일:** `src/components/absentees/AbsenceDialog.tsx`, `src/components/absentees/AbsenteeBoard.tsx`, `src/hooks/useStudents.ts`, `src/api/students.ts` / **규모:** M

#### 작업 10: 학생 관리 연결

**설명:** `/members` 명단에서 장결자를 빼고 장결자 화면 버튼을 더한다. `StudentForm`에는 상태에 따라 지정 또는 해제 버튼을 두고 `AbsenceDialog`를 연다. 장결자 화면에서 이름을 누르면 같은 팝업이 열린다. 교사 팝업의 담당 반 목록은 장결자를 포함한 전체 학생에서 뽑는 지금 방식을 유지한다.

**완료 기준:**
- [x] 팝업에서 지정하면 `/members`에서 사라지고 장결자 화면에 나온다
- [x] 반 없는 장결자도 비고를 고쳐 저장할 수 있다(지금은 반 칸이 `required`라 막힌다). 저장 뒤에도 장결이 유지된다
- [x] 장결자 화면의 팝업에서 `출석 추가`를 누르면 알림에 나온다(`["absences"]`와 출석 캐시 갱신)

**검증:**
- [x] `npx playwright test tests/e2e/absentees.spec.ts tests/e2e/homeroom.spec.ts`

**의존:** 9 / **예상 파일:** `src/app/members/page.tsx`, `src/components/students/StudentForm.tsx`, `src/components/absentees/AbsenteeBoard.tsx` / **규모:** M

#### 작업 11: 같은 이름 알림

**설명:** 설계 결정 9를 구현한다. 이름은 앞뒤 공백을 빼고 비교한다.

**완료 기준:**
- [x] 반대 세션의 장결자와 이름이 같아도 저장 전에 소속과 함께 알린다
- [x] "그래도 등록"을 누르면 등록되고, 장결자가 아닌 동명이인은 지금처럼 알림 없이 등록된다

**검증:**
- [x] `node scripts/verify-absence.mjs`, `npx playwright test tests/e2e/absentees.spec.ts`

**의존:** 2, 10 / **예상 파일:** `src/app/api/students/route.ts`, `src/api/students.ts`, `src/components/students/StudentForm.tsx`, `src/app/members/page.tsx` / **규모:** M

#### 작업 12: 사용 안내

**설명:** `/guide`의 학생 관리 절에 "장결자 관리"를 더하고, 다시 나온 학생은 이름 검색으로 체크한다는 안내와 말씀노트 안내를 고친다. 가짜 서버(`guide/mock`)에 장결자를 더해 새 화면과 버튼이 바뀐 `/members` 장면만 다시 찍는다.

**완료 기준:**
- [x] 안내 문구가 실제 버튼 이름·동작과 같고, 캡처에는 더미 이름만 있다

**검증:**
- [x] `npx playwright test tests/e2e/guide.spec.ts`
- [x] 캡처는 `guide/README.md` 순서대로 무효값 서버에서 찍고 눈으로 확인 (BUILD 4단계에서 확인)

**의존:** 10 / **예상 파일:** `src/app/guide/page.tsx`, `guide/mock/*`, `guide/pages/shots.json`, `public/guide/*` / **규모:** M

#### 작업 13: 프로젝트 문서와 시트 점검 스크립트

**설명:** `architecture.md`(시트·화면·API·폴더), `context-notes.md` 맨 위 결정, `migration-progress.md`, `yearly-sheet-operation.md`(P열과 장결자 옮기는 순서: 학년 올림 → 반 비움 → 지정일 유지 → 졸업생 제외), `AGENTS.md`(게이트 목록·안전한 스크립트), `regression-check` 스킬을 갱신한다. `verify-sheets.mjs` 머리글 목록에 `장결지정일`을 더하되 실행하지 않는다.

**완료 기준:**
- [x] 문서의 파일·API 이름이 코드와 같고, 실제 이름·시트 ID가 없다

**검증:**
- [x] `grep` 대조와 diff 확인, `node --check scripts/verify-sheets.mjs`

**의존:** 1~12 / **예상 파일:** 위 문서와 스크립트 / **규모:** M (같은 사실을 옮겨 적는 일이라 나누지 않는다)

#### 작업 14: PC 표 가운데 정렬

**설명:** `AbsenceTable`의 제목줄과 칸을 모두 가운데 정렬로 바꾼다. 이름 칸(이름과 학년·반 두 줄)과 관리 칸도 가운데이고, 장결자 탭의 `비고`만 지금처럼 왼쪽이다. 휴대폰·태블릿 목록(`AbsenceList`)은 그대로다.

**완료 기준:**
- [x] 두 탭 모두 제목줄과 같은 열의 내용이 같은 정렬이다(비고 열만 왼쪽)
- [x] 1024·1280px에서 가로 넘침이 없다

**검증:**
- [x] `npx playwright test tests/e2e/absentees.spec.ts` (제목줄과 칸의 `text-align`을 열마다 비교하는 검사 추가)

**의존:** 없음 / **예상 파일:** `src/components/absentees/AbsenteeBoard.tsx`, `tests/e2e/absentees.spec.ts` / **규모:** XS

#### 작업 15: 일괄 지정·해제 API

**설명:** 설계 결정 10을 구현한다. `sheets.ts`의 `updateCells`를 여러 행을 받는 함수로 넓히고 한 행짜리 호출은 그 위에 둔다(기존 호출부는 그대로). `src/api/absences.ts`에 호출 함수를, `useStudents`에 `setAbsenceMany`(설계 결정 7의 캐시 정리 포함)를 더한다.

**완료 기준:**
- [x] 세 명을 지정하면 그 세 행의 `장결지정일` 칸만 쓰고 쓰기 요청은 한 번이다. 이미 장결인 학생의 날짜는 그대로다
- [x] 해제에서 반 없는 1~3학년은 `skipped`로 오고 그 행은 쓰지 않는다. 새친구는 해제된다. 없는 id는 `notFound`로 오고 나머지는 처리된다
- [x] 빈 배열·문자열이 아닌 id·501개·`absent` 누락은 400, 머리글 없음은 409이고 모두 아무 칸도 쓰지 않는다. 인증 없이 401이다
- [x] 같은 id가 두 번 와도 그 칸을 한 번만 쓰고 `updated`에도 한 번만 나온다

**검증:**
- [x] `node scripts/verify-absence.mjs` (가짜 시트가 쓰기 횟수와 칸 주소를 기록)
- [x] `npx playwright test tests/e2e/api-auth.spec.ts` (`PUT /api/absences` 추가)

**의존:** 없음 / **예상 파일:** `src/app/api/absences/route.ts`, `src/lib/sheets.ts`, `src/api/absences.ts`, `src/hooks/useStudents.ts`, `scripts/verify-absence.mjs`, `tests/e2e/api-auth.spec.ts` / **규모:** M

#### 작업 16: 체크박스와 선택 막대

**설명:** 설계 결정 12대로 표 맨 앞 열과 목록 줄 왼쪽에 체크 칸을, 표 제목줄과 목록 위에 전체 선택을 더한다. 일부만 고르면 전체 선택이 `indeterminate`다. 선택 막대에는 "n명 선택됨", `선택 해제`, `n명 장결 지정`(후보 탭) 또는 `n명 장결 해제`(장결자 탭)가 있다. 체크 칸은 실제 `input type="checkbox"`에 학생 이름 `aria-label`을 붙이고 누르는 영역은 44px 이상이다.

**완료 기준:**
- [x] 체크하면 막대가 나오고 인원이 맞다. 전체 선택은 이 탭 학생 전부를 고르고 다시 누르면 비운다
- [x] 탭·오전오후를 바꾸면 선택이 비고, 명단이 새로 와 사라진 학생은 인원에서 빠진다
- [x] PC는 막대가 탭 줄과 함께 위에 붙어 겹치지 않고 표를 밀지 않는다. 후보 탭의 안내는 한 줄이다
- [x] 휴대폰·태블릿은 막대가 아래에 고정되어 마지막 줄을 가리지 않고, 아래 여백에 safe-area가 들어간다
- [x] 목록이 0명이면 전체 선택 칸과 막대가 없다

**검증:**
- [x] `npx playwright test tests/e2e/absentees.spec.ts` (1280px와 390px 각각)

**의존:** 14 / **예상 파일:** `src/components/absentees/AbsenteeBoard.tsx`, 필요하면 `src/components/absentees/SelectionBar.tsx`, `tests/e2e/absentees.spec.ts` / **규모:** M

#### 작업 17: 일괄 확인 창과 연결

**설명:** `BulkAbsenceDialog`를 기존 공용 `Dialog`(모든 화면에서 가운데 창)로 만들어 선택 막대 버튼에 붙인다. 설계 결정 11의 세 경우와 이름 8명 접기를 구현한다. 확인하면 `setAbsenceMany`를 부르고, 끝나면 선택을 비우고 탭 아래 결과 문구("n명을 지정했습니다" 등, 뺀 학생·없는 학생 안내 포함)를 보여 주며 포커스를 그 문구로 옮긴다. 실패하면 창 안에 이유를 보여 주고 선택은 그대로 둔다. 창이 열린 동안 명단이 새로 와도 문구가 바뀌지 않게 열 때 값으로 고정한다(`AbsenceDialog`와 같은 방식).

**완료 기준:**
- [x] 후보 3명 지정 뒤 새로고침 없이 두 탭 인원이 바뀌고, 메인을 거쳐 들어가도 세 명이 명단에 없다
- [x] 반 없는 학생 하나만 고르면 반 고르기 창이, 둘 이상만 고르면 안내만 나온다. 섞여 있으면 그 학생을 빼고 해제한다
- [x] 9명 이상이면 8명만 보이고 `외 n명 모두 보기`로 펼친다. 409·네트워크 오류면 창에 이유가 나오고 목록과 선택이 그대로다
- [x] 처리 뒤 결과 문구에 포커스가 있고, 다시 체크하거나 탭을 바꾸면 문구가 사라진다. 390px에서도 확인 창이 가운데 창이다

**검증:**
- [x] `npx playwright test tests/e2e/absentees.spec.ts`

**의존:** 15, 16 / **예상 파일:** `src/components/absentees/BulkAbsenceDialog.tsx`, `src/components/absentees/AbsenteeBoard.tsx`, `tests/e2e/absentees.spec.ts`, `tests/e2e/mock.ts` / **규모:** M

#### 작업 18: 사용 안내와 문서

**설명:** `/guide` "장결자 관리"에 여러 명을 한 번에 지정·해제하는 방법과 반 없는 학생 예외를 더한다. 장결자 화면 캡처(75·76)는 체크 칸이 생겨 다시 찍고, 일괄 선택 장면을 하나 더한다. `architecture.md` API 표에 `PUT /api/absences`, `context-notes.md`에 결정 10~12, `migration-progress.md`에 5단계를 적는다. 캡처용 가짜 서버(`guide/mock/intercept.js`)에 `PUT /api/absences` 응답을 더하고, `manual-check.md`에 "여러 명 지정·해제 뒤 시트 P열 확인"을 더한다.

**완료 기준:**
- [x] 안내 문구가 실제 버튼 이름과 같고 캡처에는 더미 이름만 있다
- [x] 문서의 API·파일 이름이 코드와 같다

**검증:**
- [x] `npx playwright test tests/e2e/guide.spec.ts`, 캡처는 무효값 서버에서 찍고 눈으로 확인
- [x] `grep` 대조

**의존:** 17 / **예상 파일:** `src/app/guide/page.tsx`, `guide/mock/*`, `guide/pages/shots.json`, `public/guide/*`, `docs/architecture.md`, `docs/context-notes.md`, `docs/migration-progress.md`, `docs/plans/2026-12-16-long-absentees/manual-check.md` / **규모:** S

## 전체 검증 (VERIFY)

1. 순수 검사: `verify-absence`·`verify-service-dates`·`verify-name-search`·`verify-notes-lib`·`verify-export-registry`(교적부 엑셀이 그대로인지)
2. `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs`
3. 무효값 서버와 가짜 응답으로 다섯 폭의 화면 확인. 운영 시트에는 접속하지 않는다
4. (5단계) 위 1~3을 다시 하고, 장결자 화면은 선택 막대가 떠 있는 상태로도 다섯 폭을 본다. 사람이 할 확인에 "여러 명 지정·해제 뒤 시트 P열"을 더한다(`manual-check.md`)

## 배포와 사람이 할 확인

- 예배 시간(주일·12/25)을 피해 배포한다. 배포와 P1 입력은 어느 쪽이 먼저여도 된다.
- P1에 `장결지정일`을 입력하고, 한 명을 지정·해제해 본다. 시트 열이 O열까지만 있으면 열을 하나 추가한다.
- 적용 전에 교사들에게 전체 인원과 출석률이 달라지는 이유를 알린다.

## 위험과 대응

| 위험 | 영향 | 대응 |
|---|---|---|
| 장결자가 없는데 기존 숫자가 바뀜 | 상 | 작업 4·5에서 고치기 전 값을 먼저 적고 비교한다 |
| 지정일을 엉뚱한 칸에 씀 | 상 | 머리글로 열을 찾고, 없으면 쓰지 않는다. 쓴 칸의 주소를 검사한다 |
| 화면마다 인원이 다름 | 중 | 같은 더미 데이터로 메인·출석현황·1년 통계를 맞춰 본다 |
| 시트에 직접 입력한 날짜가 다른 모양으로 바뀜 | 중 | 장결로 보지 않아 학생이 명단에 남는다. 전환 문서에 서식 확인을 적는다 |

**사전 부검 — 배포 뒤 실패했다면**

1. *주일 아침에 명단이 비었다.* P열이 없거나 값이 이상할 때 오류가 났다 → 작업 1·2의 "열 없음·잘못된 값" 검사로 잡는다.
2. *다시 온 학생을 체크하지 못했다.* 검색 대상에서 빠졌거나 PC를 썼다 → 작업 3 E2E와 작업 10의 `출석 추가` E2E로 잡고, 안내에 두 방법을 모두 적는다.
3. *다른 학생이 장결이 되었다.* 행을 찾은 뒤 다른 관리자가 앞쪽 학생을 지워 행이 밀렸다 → 기존 학생 저장과 같은 위험이다. 같은 순간에 일어나야 하고 해제로 되돌릴 수 있어 받아들인다. 쓰기 직전에 행을 찾아 간격을 줄인다.

## 검토 기록

- 반론: "장결자를 서버에서 빼면 화면을 덜 고친다." 검색 체크와 지난 기간 계산이 안 되어 화면에서 거른다. 대신 교사용 응답에 지정일이 들어가는 것을 맞바꾼다.
- 고친 것: 주일 아침 후보가 갑자기 느는 문제(결정 6), 이동 직후 옛 명단이 보이는 문제(결정 7), 반 없는 장결자의 정보 저장이 막히는 문제(작업 10)를 더했다.
- 남긴 것: 없음

## 열린 질문

없음

## 리뷰 결과 (2026-12-17)

| # | 심각도 | 발견 | 결정 |
|---|---|---|---|
| 1 | 중 | 장결자 화면에서 명단을 다시 받다 실패하면 열어 둔 학생 팝업과 입력한 내용이 사라짐 | 수정 — 받아 둔 명단이 있으면 화면 유지(`AbsenteeBoard.tsx`) |
| 2 | 중 | 반이 없는 장결자는 출석을 체크해도 말씀노트 QR 명단에 나오지 않는데 안내에 없음 | 수정 — 사용 안내와 `yearly-sheet-operation.md`에 추가 |
| 3 | 중 | 지정하는 순간 다른 관리자가 앞줄 학생을 지우면 다른 학생이 장결이 될 수 있음 | 그대로 — 계획의 "사전 부검" 3번에서 받아들인 위험. 기존 학생 저장과 같고 해제로 되돌린다 |
| 4 | 하 | `그래도 등록`이 필수 칸 검사를 건너뛰어 반 없이 등록됨 | 수정 — 등록 전에 필수 칸 검사(`StudentForm.tsx`) |
| 5 | 하 | 확인 창 오류 문구의 대비가 2.78:1 | 수정 — 글자를 `ink`로 변경(`AbsenceDialog.tsx`) |

- 1·4번은 실패하는 테스트를 먼저 확인한 뒤 고쳤다
- 보안 점검: `security-review` 스킬은 `origin/HEAD`가 없어 쓰지 않고 직접 수행. 새 API의 `requireRole`, 응답 필드, 비밀값·개인정보·새 패키지 문제 없음
- `simplify`는 따로 정리할 중복이 보이지 않아 생략했다
- 재검증 결과는 verify.md "리뷰 수정 뒤 재검증"

## 리뷰 결과 — 5단계 정렬·일괄 선택 (2026-12-18, 범위 `aa4c8c2..HEAD`)

| # | 심각도 | 발견 | 결정 |
|---|---|---|---|
| 1 | 하 | 휴대폰 하단 선택 막대의 그림자 색이 `rgba(25,50,91,…)`로 다른 화면(`rgba(30,34,51,…)`)과 다름 | 수정 — `30,34,51`로 맞춤(`AbsenteeBoard.tsx`) |

- `code-review`: 중요한 발견 없음
- 보안 점검: `security-review` 스킬은 `origin/HEAD`가 없어 쓰지 않고 직접 수행. `PUT /api/absences` 첫 줄 `requireRole(['admin'])`, 입력 검사(ids 1~500·boolean), `RAW` 쓰기, 응답은 id 목록만. 비밀값·개인정보 문제 없음
- UI 리뷰: VERIFY의 다섯 폭 스크린샷·측정값 기준으로 반응형·상태·접근성·문구·조작 안전 통과
- `simplify`는 늘어난 코드가 새 기능 몫이고 중복이 보이지 않아 생략했다
- 수정 뒤 재검증: `test:e2e` 167개 통과, `tsc` 통과, `build` 통과, `verify-local-only-routes` 통과
