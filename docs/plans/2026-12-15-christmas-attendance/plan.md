# 구현 계획: 성탄절 출석체크

- spec: ./spec.md
- 상태: 검증 완료
- 승인: 2026-12-15

## 개요 (Context)

메인 화면은 일요일에만 출석을 받아, 금요일인 2026-12-25 성탄절 예배에서는 카드가 잠긴다. 매년 12/25 당일에 체크를 자동으로 열고, 평일 성탄절은 기록만 하고 주일 집계에서는 뺀다. 가장 중요한 조건은 **주일 체크가 하루도 막히지 않는 것**이다. 2026-12-20 주일에 운영에서 확인할 수 있도록 12/19(토)까지 배포하는 것이 목표다.

## 설계 결정

1. **메인은 날짜 대신 "오늘"을 상태로 둔다.** `date`(체크 대상)와 `isCheckable`을 `today`에서 계산한다.
   - 동인: 주일이 잠기지 않을 것, 자정이 지나면 전날 체크가 닫힐 것, 변경이 작을 것
   - 버린 안: `date`만 1분마다 갱신. 12/25→12/26에는 `date`가 그대로라 화면이 다시 그려지지 않고 카드가 열린 채 남을 수 있다
2. **올해 12/25만 후보로 본다.** 월~토요일 성탄절 뒤에는 12/26~12/31에 반드시 일요일이 있어, 새해에 지난해 성탄절이 최근 예배일이 되는 일은 없다. 이 가정은 작업 1의 전수 검사로 증명한다.
   - 버린 안: 지난해 12/25까지 비교. 결과가 같은데 코드만 는다
3. **일요일 판정 `isSundayDate(date: string)`은 `src/lib/attendance-count.ts`에 둔다.** 이 파일은 엑셀 스크립트가 직접 읽어 다른 파일을 import할 수 없다. 나머지 집계 세 곳이 여기서 가져다 쓴다. `YYYY-MM-DD`를 UTC로 고정해 서버 시간대와 무관하게 한다.
   - 버린 안: `date.ts`에 두기. `attendance-count.ts`가 가져올 수 없어 규칙이 두 벌이 된다
4. **`/history`는 일요일 목록과 조회 날짜 목록을 나눈다.** 일요일 목록(`sundaysThisYear`)은 기간 계산, 새 목록은 하루 조회에 쓴다. 성탄절을 고른 동안 쓰는 기간은 1주로 **계산**하고 원래 고른 기간은 남겨 둔다.
   - 버린 안: 기간 상태를 1로 덮어쓰기. 4주 보기에서 화살표로 성탄절을 지나가면 4주 선택이 사라진다
5. **집계 네 곳은 실제 코드를 Node에서 실행해 검사한다.** E2E 서버는 시트에 닿지 못해 `/api/stats` 계산을 검사할 수 없다. `node:module`의 `registerHooks`로 `@/` 경로를 잇고, 시트·인증·로그 모듈은 가짜로 바꾼다. 진짜 `sheets.ts`를 읽으려 하면 검사가 실패하게 한다.
   - 버린 안: 코드 확인만 하기(숫자가 같다는 증거가 없다), 테스트 러너 설치(범위 밖)

## 작업 목록

### 1단계: 기반 — 날짜와 집계
- [x] 작업 1: 예배일 날짜 함수
- [x] 작업 2: 집계 네 곳을 주일만 세기

### 체크포인트: 기반
- [x] `verify-service-dates`·`verify-export-registry`·`verify-notes-lib`·`tsc` 통과
- [x] 주일만 있는 데이터의 집계가 고치기 전과 같음을 사용자에게 보고하고 확인받음

### 2단계: 화면
- [x] 작업 3: 메인 출석체크
- [x] 작업 4: `/history` 성탄절 하루 조회
- [x] 작업 5: `/members` 성탄절 출석 수정

### 체크포인트: 화면
- [x] `npm run test:e2e`, `npx tsc --noEmit` 통과 (2026-12-15, 131개)
- [x] 사용자 확인

### 3단계: 안내와 문서
- [x] 작업 6: 사용 안내 문구
- [x] 작업 7: 프로젝트 문서

### 체크포인트: 완료
- [x] spec 성공 기준 충족(사람이 할 확인 제외)
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 예배일 날짜 함수

**설명:** `src/lib/date.ts`에 순수 함수 두 개를 더한다. `mostRecentServiceDate(from)`은 최근 일요일과 올해 지난 12/25 중 늦은 날짜, `serviceDatesThisYear(from)`은 올해 지난 일요일에 평일 12/25를 더한 목록(최신이 앞)이다. 기존 `mostRecentSunday`·`sundaysThisYear`·`countSundays`는 고치지 않는다.

**완료 기준:**
- [x] spec의 날짜 10개가 표와 같다
- [x] 2026~2040년 매일 검사: 모든 일요일에 체크 대상이 그날이고, 12/25가 아닌 날은 열림 여부가 기존 `mostRecentSunday` 방식과 같다
- [x] 목록에 12/25는 당일부터 12/31까지 한 번만 나온다(주일 성탄절 포함)

**검증:**
- [x] `node scripts/verify-service-dates.mjs`
- [x] 같은 명령을 `TZ=UTC`, `TZ=Asia/Seoul`, `TZ=America/Los_Angeles`로도 실행

**의존:** 없음
**예상 파일:** `src/lib/date.ts`, `scripts/verify-service-dates.mjs`(새 파일, 시트 접근 없음)
**규모:** S

#### 작업 2: 집계 네 곳을 주일만 세기

**설명:** **코드를 고치기 전에** 주일만 있는 더미 출석으로 네 곳의 결과를 구해 기대값으로 적는다. 그다음 `isSundayDate`를 만들고 `countByMember`·`countServiceDays`, `/api/stats`, `/api/stats/member`, `buildRangeStats`가 일요일 기록만 세게 한다. `/api/stats`의 이상한 기록 처리 등 다른 동작은 건드리지 않는다.

`verify-export-registry.mjs`의 1년 경계 더미 날짜(2025-12-10 수, 12-11 목)는 일요일이 아니어서 새 규칙과 맞지 않는다. 앞뒤 일요일(12-07, 12-14)로 바꾸고, "1년 전 당일 포함"은 당일이 일요일인 `today=2026-12-07`로 따로 검사한다.

**완료 기준:**
- [x] 주일만 있는 데이터의 네 결과가 고치기 전 기대값과 같다
- [x] 2026-12-25(금) 기록을 더해도 네 결과가 같다. 고치기 전 코드에서는 이 검사가 실패하는 것을 먼저 확인한다
- [x] 2033-12-25(일) 기록은 네 곳 모두에서 세어진다

**검증:**
- [x] `node scripts/verify-service-dates.mjs` (API 두 개는 실제 `GET`을 가짜 시트로 호출)
- [x] `node scripts/verify-export-registry.mjs`
- [x] `npx tsc --noEmit`

**의존:** 작업 1(같은 검사 파일)
**예상 파일:** `src/lib/attendance-count.ts`, `src/lib/attendance-range.ts`(집계 부분만), `src/app/api/stats/route.ts`, `src/app/api/stats/member/route.ts`, 검사 스크립트 2개
**규모:** M (제품 코드 4개. 같은 조건 한 줄을 반복하는 변경이라 나누지 않는다)

#### 작업 3: 메인 출석체크

**설명:** `src/app/page.tsx`가 `today`(한국 날짜 문자열)를 상태로 갖고 `date`와 `isCheckable`을 계산한다. `visibilitychange`와 1분 타이머로 `today`를 갱신하며, `ClassNotesScreen.tsx`의 효과와 같은 구조를 쓴다. 저장 요청과 잠금 안내는 기존 코드를 그대로 쓴다.

**완료 기준:**
- [x] 시계를 2026-12-20·25·26·27, 2027-01-03에 두고 열면 출석일과 잠금 상태가 spec 표와 같다
- [x] 12/25에 누르면 POST의 `date`가 `2026-12-25`이고, 12/27에 누르면 `2026-12-27`이다
- [x] 켜 둔 화면이 새로고침 없이 바뀐다: 12/25→12/26은 잠기고, 12/25→12/27과 12/20→12/27은 12/27로 열린다

**검증:**
- [x] `npx playwright test tests/e2e/christmas.spec.ts tests/e2e/attendance.spec.ts tests/e2e/name-search.spec.ts tests/e2e/gates.spec.ts`
- [x] 화면 복귀(`visibilitychange`)와 1분 타이머를 각각 따로 검사

**의존:** 작업 1
**예상 파일:** `src/app/page.tsx`, `tests/e2e/christmas.spec.ts`(새 파일, 기존 `page.clock`·`page.route` 방식)
**규모:** S

#### 작업 4: `/history` 성탄절 하루 조회

**설명:** 날짜 선택과 화살표는 `serviceDatesThisYear`, 기간 계산과 맞춤 기간은 `sundaysThisYear`를 쓴다. 성탄절을 고르면 기간 선택을 1주로 보이고 `disabled`로 잠근다. `resolveRange`는 일요일 목록에 없는 날짜를 하루 구간으로 돌려준다(지금은 가장 최근 일요일로 바뀐다). 접근성 이름의 "이전/다음 주일", "(일요일)"은 실제 목록에 맞게 고친다.

**완료 기준:**
- [x] `12-25(금)`을 고르면 `date=2026-12-25`로 하루만 조회하고 기간이 1주로 잠긴다
- [x] 12/27에서 2주를 고르면 구간이 12/20~12/27이고, 응답에 성탄절이 있어도 평균·개근·추이가 주일 2회 기준이다
- [x] 4주 선택 중 화살표로 성탄절을 지나 주일로 가면 4주가 유지되고, 맞춤 기간 목록에는 성탄절이 없다

**검증:**
- [x] `npx playwright test tests/e2e/christmas.spec.ts`
- [x] `node scripts/verify-service-dates.mjs`에 `resolveRange` 경우 추가
- [x] VERIFY에서 360·390·768·1024·1280px로 잠긴 기간 선택의 모양과 가로 넘침 확인. `/`에서 명단을 받은 뒤 이동해도 게이트가 막는지 확인

**의존:** 작업 1, 2
**예상 파일:** `src/app/history/page.tsx`, `src/components/history/ServiceDateSelector.tsx`, `src/lib/attendance-range.ts`, `tests/e2e/christmas.spec.ts`
**규모:** M

#### 작업 5: `/members` 성탄절 출석 수정

**설명:** 학생·교사 수정 창의 날짜 목록을 `serviceDatesThisYear`로, `/members` 머리 날짜를 `mostRecentServiceDate`로 바꾼다. 라벨 "예배일 (일요일)"은 "예배일"로 고친다.

**완료 기준:**
- [x] 12/27에 학생·교사 수정 창을 열면 `2026-12-25(금)`을 고를 수 있고 기본값은 12/27이다
- [x] 12/25를 골라 추가·취소하면 요청의 `date`가 `2026-12-25`다
- [x] 12/26에 `/members` 머리 날짜가 12/25로, 메인과 같다

**검증:**
- [x] `npx playwright test tests/e2e/christmas.spec.ts tests/e2e/homeroom.spec.ts`

**의존:** 작업 1
**예상 파일:** `src/components/students/StudentForm.tsx`, `src/components/teachers/TeacherForm.tsx`, `src/app/members/page.tsx`, `tests/e2e/christmas.spec.ts`
**규모:** M

#### 작업 6: 사용 안내 문구

**설명:** `src/app/guide/page.tsx`에서 사실과 달라지는 문구만 고친다. 카드가 눌리는 날(주일과 성탄절), `/history`에서 성탄절은 하루만 본다는 점, 출석 수정 날짜, 평일 성탄절은 출석률에 넣지 않는다는 점이다. 안내 이미지는 다시 찍지 않는다.

**완료 기준:**
- [x] "카드는 주일 당일에만 눌려요"에 성탄절이 들어간다
- [x] 출석현황·출석 고치기 안내가 실제 동작과 맞다
- [x] 말씀노트 안내의 "일요일" 문구는 그대로다

**검증:**
- [x] `npx playwright test tests/e2e/guide.spec.ts`

**의존:** 작업 3~5
**예상 파일:** `src/app/guide/page.tsx`
**규모:** XS

#### 작업 7: 프로젝트 문서

**설명:** 바뀐 방침과 새 검사 명령을 기록한다. 새 검사 스크립트는 안전 목록에 넣어 이후 작업에서도 실행할 수 있게 한다.

**완료 기준:**
- [x] `docs/context-notes.md` 맨 위에 `(2026-12-15)` 결정을 추가하고, "출석 날짜는 항상 일요일이다" 항목에서 새 결정을 가리킨다
- [x] `docs/architecture.md`(출석 Date 설명·통계 API·함수·스크립트)와 `docs/migration-progress.md`를 갱신한다
- [x] `AGENTS.md`와 `regression-check` 스킬의 안전한 스크립트 목록에 `verify-service-dates.mjs`를 넣는다

**검증:**
- [x] 문서의 함수명·파일명을 코드와 `grep`으로 대조하고, 실제 이름·시트 ID가 없는지 diff로 확인

**의존:** 작업 1~6
**예상 파일:** 위 문서 5개
**규모:** M

## 전체 검증 (VERIFY)

평소 쓰는 개발 서버를 끄고 아래 순서로 실행한다. 모두 운영 시트에 닿지 않는다.

1. `npm run test:e2e`
2. `npx tsc --noEmit`
3. `npm run build`
4. `node scripts/verify-local-only-routes.mjs`
5. `node scripts/verify-service-dates.mjs`, `verify-export-registry.mjs`, `verify-notes-lib.mjs`, `verify-name-search.mjs`

**사람이 할 확인:** 12/19까지 배포 → 12/20 주일 정상 체크 → 12/25 예배 전 카드 열림 → 12/27 주일 카드 열림.

## 위험과 대응

| 위험 | 영향 | 대응 |
|------|------|------|
| 주일에 성탄절 날짜가 잡혀 카드가 잠김 | 상 | 15년치 모든 날짜 검사(작업 1), 실제 화면 12/20·27·1/3 검사(작업 3), 12/20 전 배포 |
| 켜 둔 화면이 지난 날짜에 머묾 | 상 | 타이머와 화면 복귀를 각각 E2E로 검사(작업 3) |
| 요일 계산이 시간대 때문에 밀려 주일 기록이 빠짐 | 상 | 문자열을 UTC로 고정, 시간대 세 곳에서 실행(작업 1·2) |
| 집계 한 곳을 빠뜨려 화면마다 출석률이 다름 | 중 | 네 곳을 같은 더미 데이터로 검사(작업 2) |
| 운영 시트에 예상 못 한 평일 기록이 있어 기존 숫자가 바뀜 | 하 | `context-notes.md`에 2026년 출석 32일 중 평일 0일로 확인한 기록이 있다. 그 뒤로도 앱에는 평일을 고를 방법이 없었다 |
| 12/25 당일 카드가 열리지 않음 | 중 | `/members`에서 12/25를 골라 입력한다. 배포 자체가 문제면 종이로 받아 두고 나중에 입력한다 |

시트 구조·인증·공개 API 형식은 바뀌지 않아 고위험 변경이 아니다.

## 검토 기록

- 반론: "성탄절 한 번 때문에 집계와 화면을 많이 고친다." 메인만 열면 잘못 찍은 출석을 고칠 수 없고 출석률이 틀어진다. 제품 코드는 기존 목록·조건을 바꾸는 수준으로 제한하고 특별 예배일 기능은 만들지 않는다. 맞바꾼 것은 검사 스크립트의 가짜 모듈 연결 코드가 늘어나는 점이다.
- 고친 것: 날짜만 갱신하면 자정 뒤 카드가 열린 채 남는 문제(결정 1), 성탄절을 지나면 4주 선택이 사라지는 문제(결정 4), 새 규칙에 걸리는 기존 엑셀 검사 날짜(작업 2).
- 남긴 것: 없음

## 열린 질문

없음

## 실행 기록

- 2026-12-15 테스트 서버 멈춤: 이전 실행의 `.next/dev` 캐시가 남은 채 소스가 바뀌면 `/` 컴파일이 끝나지 않고 CSS 작업자가 수십 개 떠서 메모리가 바닥났다(여러 번 재현, 빈 캐시에서는 정상). 정확한 원인은 확인하지 못했다. 소스를 고친 뒤에는 `.next/dev`를 비우고 실행한다. 빈 캐시의 첫 실행은 컴파일 지연으로 일부 테스트가 시간 초과될 수 있어, 소스를 그대로 두고 한 번 더 실행해 판단한다.
