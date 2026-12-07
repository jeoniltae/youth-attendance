# 구현 계획: 담당 교사 표시를 교사 반 배정으로 통일

- spec: ./spec.md
- 상태: 완료 (2026-12-07 SHIP — deploy-gate GO `4bc2b44`. 이력: 리뷰 완료 — 4건 수정·1건 수용·표시 문제 2건 수정, 검증 완료 `980b45c`)
- 원래 기능: [2026-12-06-class-homeroom-teachers](../2026-12-06-class-homeroom-teachers/plan.md) (완료, `a55fb96` 기준)

## 개요

학생 `Teacher` 칸(자유 입력)을 쓰던 화면 세 곳(학생 팝업 "담당 교사", 교적부 반별 칩, `/members` 카드 보조 문구)을 교사 쪽 데이터로 바꾼다. 학년 반은 반 배정(`homeroomClass`·`homeroomRole`), 새친구는 `새친구반` 팀을 쓴다. 메인·`/members` 새친구 섹션 머리에 담당 칩을 붙이고, `/members` 반 머리에 메인과 같은 담임·부담임 칩을 붙인다. 시트·타입·API는 바꾸지 않는다.

## 설계 결정

- **찾는 규칙은 `src/lib/homeroom.ts` 한 곳에 둔다.**
  - `homeroomOf(teachers, grade, cls)`: 같은 학년 팀(`gradeOfTeam`)·같은 반 교사를 역할별로 가나다순으로 모은다. 메인 `groupStudentsAndTeachers`의 `homeroomNames`를 이 함수로 바꾼다(동작 같음, 기존 E2E로 확인).
  - `newFamilyTeachersOf(teachers)`: 팀이 `새친구반`인 교사 이름(가나다순).
  - `homeroomLabel`: 팝업·교적부 칩 문자열. 학년 반은 `담임 A · 부담임 B`, 부담임이 없으면 `담임 A`, 둘 다 없으면 `미배정`. 새친구는 `A`, 없으면 `미배정`.
  - 반 배정 필드가 없는 교사(헤더 추가 전 응답·가이드 촬영 데이터)는 기존처럼 `?? ""`로 읽는다.
- **넘겨받는 교사 목록은 이미 화면에 있는 것을 쓴다.** 새 요청은 없다.
  - `/members`: `teachersHook.teachers`(페이지 세션)
  - 교적부: `useRoster`의 `teachers`
  - 메인: `groupStudentsAndTeachers`가 받는 `teachers`
  - 세션 필터는 따로 하지 않는다. 각 목록이 이미 페이지 세션 것만 담고 있다.
- **어느 교사 목록을 쓸지:** `groupStudentsAndTeachers`는 지금처럼 필수 필드가 다 있는 교사(`completeTeachers`)만 쓴다. 팝업·교적부는 받은 목록을 그대로 쓰되, 이름이 빈 교사는 뺀다.
- **팝업의 `teacher` 값은 보존만 한다.** draft의 `teacher`는 열 때 값 그대로 두고 입력 칸과 연결을 끊는다. 표시값은 draft의 학년·반으로 매번 계산한다. 학생 팝업에서 세션을 바꿀 수 있어도 목록은 페이지 세션 기준이다(교사 팝업의 반 목록과 같은 한계, 표시 전용이라 저장 영향 없음).
- **칩 컴포넌트 분리:**
  - `GradeSection.tsx`의 `HomeroomChips`와 칩 스타일 상수를 `src/components/attendance/HomeroomChips.tsx`로 옮긴다. 모양은 바꾸지 않는다.
  - 같은 파일에 `NewFamilyTeacherChip`(라벨 분리형, 왼쪽 칸 `담당`, `gold` 토큰)을 둔다. 이름이 여럿이면 칩을 여럿 그린다.
  - 섹션 머리는 메인 반 머리처럼 `flex-wrap`으로 두고, 인원 수는 오른쪽 `shrink-0`.
- **`TopGroup`에 `newFamilyTeachers?: string[]`를 추가한다.** 새친구 그룹에만 채운다. 사용 안내 촬영 데이터는 고치지 않는다(새친구반 교사가 있으면 칩이 생길 수 있음 → 작업 4에서 확인만).
- **스킬:** `karpathy-guidelines`, `ponytail`(lite), `react-best-practices`. 테스트는 Playwright E2E(기존 `tests/e2e/homeroom.spec.ts`에 추가). `design: existing`이라 `frontend-design`은 부르지 않는다.

## 작업 목록

### 1단계: 기반
- [x] 작업 1: 찾기·표시 함수와 칩 컴포넌트 분리 (동작 변화 없음)

### 체크포인트: 기반
- [x] `npx tsc --noEmit` 통과, `npm run test:e2e` 기존 37개 통과(메인 칩 동작 그대로)
- [x] 사용자 확인 후 다음으로 진행

### 2단계: 핵심 기능
- [x] 작업 2: 새친구 담당 칩 (메인·`/members`)과 `/members` 반 머리 칩·보조 문구 제거
- [x] 작업 3: 학생 팝업 "담당 교사" 읽기 전용 표시
- [x] 작업 4: 교적부 반별 칩·새친구 칩

### 체크포인트: 핵심 기능
- [x] spec 시나리오 1~8 E2E 통과, 360px 새친구 섹션 머리 넘침 없음
- [x] 사용자 확인 후 다음으로 진행

### 3단계: 마무리
- [x] 작업 5: 문서 갱신

### 체크포인트: 완료
- [x] spec 성공 기준 모두 충족
- [x] `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` 통과
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 찾기·표시 함수와 칩 컴포넌트 분리

**설명:**
- `src/lib/homeroom.ts`에 `homeroomOf`·`newFamilyTeachersOf`·`homeroomLabel`을 추가한다.
- `group-members.ts`의 `homeroomNames`를 `homeroomOf` 호출로 바꾼다.
- `HomeroomChips`(+ `SPLIT` 등 스타일 상수)를 `src/components/attendance/HomeroomChips.tsx`로 옮기고 `GradeSection`이 import한다.
- 화면 변화가 없는 리팩터링이다.

**완료 기준:**
- [x] 메인 반 머리 칩 마크업이 이전과 같다(기존 E2E 4개 통과)
- [x] 새 파일 상단에 한국어 한 줄 주석
- 메모(BUILD): 표시 문구는 `homeroomLabel`(학년 반)·`newFamilyLabel`(새친구) 두 함수로 나눔. 서버 로그의 DECODER 오류(무효 키, 의도됨)·hydration 경고(기존 문제)는 변경과 무관

**검증:**
- [x] `npx tsc --noEmit`, `npm run test:e2e` (37 통과)

**의존:** 없음
**예상 파일:** `src/lib/homeroom.ts`, `src/lib/group-members.ts`, `src/components/attendance/HomeroomChips.tsx`(신규), `src/components/attendance/GradeSection.tsx`
**규모:** S

#### 작업 2: 새친구 담당 칩과 `/members` 반 머리 칩

**설명:**
- `TopGroup.newFamilyTeachers`를 추가하고 새친구 그룹에 `newFamilyTeachersOf(completeTeachers)`를 채운다.
- 학생 `secondary: s.teacher` 2곳(학년 반, 새친구)을 뺀다.
- 메인 `GradeSection`의 섹션 머리: 제목 옆에 `NewFamilyTeacherChip`을 붙인다.
- `/members` `RosterSection`: 반 머리 제목 옆에 `HomeroomChips`를, 섹션 머리에 `NewFamilyTeacherChip`을 붙인다. 레이아웃은 메인과 같게 맞춘다.

**E2E** (`homeroom.spec.ts`, 더미 이름):
- 메인: roster 가짜 응답에 `새친구반` 교사 1명 + 새친구 학생 → 새친구 섹션에 `담당 홍길동`. 새친구반 교사가 없으면 칩이 없다.
- `/members`: `admin_token` + students·teachers 가짜 응답 → 학생 카드에 학생 `teacher` 값이 보이지 않고, `1-2반` 머리에 담임·부담임 칩, 새친구 섹션에 담당 칩.
- 360px에서 새친구 섹션 머리 `scrollWidth <= clientWidth`.

**완료 기준:**
- [x] spec 시나리오 5·6 E2E 통과
- [x] 교사 카드 보조 문구는 그대로(교사 카드는 원래 보조 문구 없음)
- 메모(BUILD): 컴포넌트 이름은 `NewFamilyTeacherChips`(여럿이면 여러 칩). E2E RED(5개 실패) → GREEN(homeroom 17개, 전체 43개 통과). 사용 안내 촬영 데이터에 `새친구반` 교사가 있어 새친구 섹션에 담당 칩이 생긴다 — 촬영 이미지는 다시 찍지 않음(spec 비목표)

**검증:**
- [x] `npm run test:e2e`, `npx tsc --noEmit`
- [x] 수동 확인: 구글 환경변수를 무효값으로 덮은 `next dev` + 가짜 응답으로 메인·`/members` 360px·1280px 스크린샷(저장소 밖)

**의존:** 작업 1
**예상 파일:** `src/lib/group-members.ts`, `src/components/attendance/HomeroomChips.tsx`, `src/components/attendance/GradeSection.tsx`, `src/app/members/page.tsx`, `tests/e2e/homeroom.spec.ts`
**규모:** S

#### 작업 3: 학생 팝업 "담당 교사" 읽기 전용 표시

**설명:**
- `StudentForm`에 `teachers: Teacher[]` prop을 추가하고, `/members`가 `teachersHook.teachers`를 넘긴다.
- "담당 교사" 칸을 `readOnly` + 흐린 배경으로 바꾼다. 값은 draft의 학년·반으로 `homeroomLabel`을 계산한다. 새친구 학년이면 새친구반 교사를 쓴다.
- `onChange`를 없애 draft `teacher`가 열 때 값 그대로 저장되게 한다.

**E2E:**
- 1학년 2반 학생 팝업 → `담임 … · 부담임 …` 표시, 칸이 편집 불가.
- 반을 `3`으로 바꾸면 표시가 바뀐다(배정 없음 → `미배정`).
- 저장 → PUT 본문 `teacher`가 가짜 응답의 원래 값과 같다.
- 새친구 학생 팝업 → 새친구반 교사 이름.

**완료 기준:**
- [x] spec 시나리오 1~4 E2E 통과
- [x] 배정 없는 반은 `미배정`(시나리오 8 일부 — 필드 없는 교사 강구름이 섞인 목록에서 1-3반 `미배정`)
- 메모(BUILD): RED에서 표시 3개 실패, 저장 보존 테스트는 기존 코드도 보존하므로 처음부터 통과(회귀 방지용으로 유지). 반 칸 라벨은 필수 표시(*) 때문에 `getByRole("textbox", { name: /^반/ })`로 찾음. 작업 2 스크린샷용 3300 서버가 남아 E2E 서버가 못 떠서 종료 후 실행

**검증:**
- [x] `npm run test:e2e`(47 통과), `npx tsc --noEmit`

**의존:** 작업 1
**예상 파일:** `src/components/students/StudentForm.tsx`, `src/app/members/page.tsx`, `tests/e2e/homeroom.spec.ts`
**규모:** S

#### 작업 4: 교적부 반별 칩·새친구 칩

**설명:**
- `RegistryTable`에 `teachers: Teacher[]` prop을 추가하고, `page.local.tsx`가 roster의 `teachers`를 넘긴다.
- `classTeachers`를 바꾼다. 학년 탭은 학생 반 번호마다 `homeroomLabel`을 쓰고, 새친구 탭은 `새친구반` 칩 하나를 만든다.
- 칩 마크업은 유지한다.
- 사용 안내 촬영 데이터(`guide/mock/data.json`)에 `새친구반` 교사가 있는지 확인한다. 있으면 촬영 화면에 새 칩이 생긴다는 사실만 기록하고 이미지는 다시 찍지 않는다(spec 비목표).

**E2E:** E2E 서버가 `next dev`라 `/registry` 라우트가 있다.
- `registry` 게이트 토큰 + roster·rates 가짜 응답 → 1학년 탭 반별 칩 이름이 반 배정 기반이고 배정 없는 반은 `미배정`.
- 새친구 탭에 `새친구반 홍길동` 칩.
- 반 배정 필드가 없는 교사만 있으면 학년 칩이 모두 `미배정`.

**완료 기준:**
- [x] spec 시나리오 7·8 E2E 통과
- [x] 인증 전 렌더 차단(`!registryAuth.isAuthenticated ? null`)이 그대로(분기 미변경, `RegistryTable`에 prop만 추가)
- 메모(BUILD): 새친구 탭 범례 문구는 `담당 교사`(학년 탭은 `담임 및 부담임` 유지). 필드 없는 응답 테스트는 처음에 기존 코드에서도 통과해서 `옛표기` 미노출 조건을 더해 RED 확인. 사용 안내 촬영 데이터(`guide/mock/data.json`)에 `새친구반` 교사 1명이 있어 메인·`/members` 새친구 섹션에 담당 칩이 생긴다 — 촬영 이미지는 다시 찍지 않음(spec 비목표)

**검증:**
- [x] `npm run test:e2e`(50 통과), `npx tsc --noEmit`, `npm run build` + `node scripts/verify-local-only-routes.mjs`

**의존:** 작업 1
**예상 파일:** `src/components/registry/RegistryTable.tsx`, `src/app/registry/page.local.tsx`, `tests/e2e/homeroom.spec.ts`
**규모:** S

#### 작업 5: 문서 갱신

**설명:**
- `docs/architecture.md`의 `/`·`/members`·`/registry` 화면 설명과 폴더 구조(`HomeroomChips.tsx`)를 갱신한다.
- `docs/migration-progress.md`에 BUILD 항목을 추가한다.
- `docs/context-notes.md` 맨 위에 판단 근거를 추가한다.
  - 학생 `Teacher`를 보존만 하는 이유
  - 새친구는 팀으로 찾는 이유
  - `/members`에 미배정 강조를 두지 않은 이유

**완료 기준:**
- [x] architecture가 코드와 일치(Students `Teacher` 설명·화면 표 3줄·폴더 구조 `HomeroomChips.tsx`·lib·tests)
- [x] 개인정보·비밀값 없음
- 메모(BUILD): migration-progress의 이전 기능 후속 항목(교적부 칩)을 완료로 표시

**검증:**
- [x] 수동 확인: `git diff docs/`로 실명·연락처·시트 ID 없음

**의존:** 작업 2, 3, 4
**예상 파일:** `docs/architecture.md`, `docs/migration-progress.md`, `docs/context-notes.md`
**규모:** XS

## 위험과 대응

| 위험 | 영향 | 대응 |
|------|------|------|
| 칩 컴포넌트를 옮기다 메인 칩 모양이 바뀜 | 중 | 작업 1을 동작 변화 없는 리팩터링으로 분리하고, 기존 E2E 4개로 확인한 뒤 진행 |
| 학생 저장이 `Teacher` 칸을 비워 기존 값을 잃음 | 중 | draft `teacher`를 열 때 값 그대로 보존, PUT 본문 E2E로 확인 |
| 새친구 섹션 머리가 폰에서 넘침 | 하 | `flex-wrap` + 인원 수 `shrink-0`, 360px E2E 넘침 검사 |
| 게이트 화면 캐시 누수 | 하 | 게이트 구성·렌더 차단 코드는 건드리지 않는다. 교적부 렌더 차단 분기 유지를 완료 기준에 넣음 |
| 사용 안내 촬영 이미지와 실제 화면 차이 | 하 | spec 비목표로 수용, 작업 4에서 차이 여부만 기록 |

## 열린 질문

- 없음

## 리뷰 결과 (2026-12-07, 대상 `a55fb96..980b45c`)

| # | 심각도 | 내용 | 처리 |
|---|---|---|---|
| 1 | 중요 | 학생 팝업에서 소속을 바꾸면 페이지 세션 교사로 찾아 다른 세션 이름을 보여 줌 | 수정 — 소속이 페이지 세션과 다르면 `저장 후 확인` |
| 2 | 중요 | 학생 반 값의 앞뒤 공백 처리가 팝업(trim)과 메인·교적부(그대로)에서 달라 결과가 어긋남 | 수정 — `homeroomOf`가 학생·교사 반 값을 모두 trim해 비교, 호출부는 원래 값 전달 |
| 3 | 사소함 | 교적부·팝업만 ID 없는 교사까지 셈(메인·`/members`는 `completeTeachers`) | 수정 — 찾기 함수 2개가 ID·이름·팀이 있는 교사만 사용 |
| 4 | 사소함 | `class`가 없으면 `draft.class.trim()`에서 팝업이 멈춤 | 수정 — 2번과 함께 `homeroomOf`가 `?? ""`로 처리 |
| 5 | 사소함 | 학생이 없는 반의 배정은 교적부에 안 보임 | 수용 — spec "반 목록은 학생 반 번호에서" |
| V1 | VERIFY | 360px 팝업에서 담당 교사 문구 잘림 | 수정 — 생년월일·담당 교사 줄을 휴대폰 1열(sm 이상 2열), `title`로 전체 문구 |
| V2 | VERIFY | 읽기 전용 회색 배경 미적용(`bg-paper`와 충돌) | 수정 — `cn`(twMerge)으로 클래스 병합 |

- 보안 점검(직접): 민감 파일 없음, 비밀값·연락처 패턴 0건, API 변경 0줄(데이터 API 노출 범위 그대로), 스크린샷은 저장소 밖. security-checklist 4항목 이상 없음
- `simplify` 생략 — 변경이 작고 중복은 `homeroom.ts`로 이미 모음
- 재검증: E2E 54개(새 4개, RED 확인 후 GREEN)·tsc·build·verify-local-only-routes·verify-notes-lib 통과, 360·1280px 팝업 화면 다시 확인
