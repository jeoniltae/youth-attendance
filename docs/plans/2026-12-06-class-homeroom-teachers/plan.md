# 구현 계획: 메인 출석부 반별 담임·부담임 표시

- spec: ./spec.md
- 상태: 완료 (2026-12-06 SHIP — deploy-gate GO `d155c40`. 이력: 리뷰 완료 — 4건 모두 수정, 검증 완료 `d79f703`)

## 개요

Teachers 시트에 반 배정(`Class`·`Role`)을 추가하고, 관리자가 교사 수정 팝업(`/members`)에서 입력하며, 메인 출석부(`/`)의 반 머리에 담임·부담임을 역할 칩(시안 B)으로 보여 준다. 새 API는 없고 `/api/roster`가 이미 주는 `teachers`를 쓴다.

## 설계 결정

- **새 칸은 J(`Class`)·K(`Role`) 고정** — `teacherToRow`가 헤더 이름이 아니라 A열부터 순서대로 쓰기 때문. 헤더 스크립트는 A~I가 예상 순서(`ID,Session,Team,Name,Phone,Address,Birthdate,Notes,Lunar`)가 아니면 아무것도 고치지 않고 멈춘다.
- **반 배정 규칙은 `src/lib/homeroom.ts` 한 곳에** — 역할 상수(`담임`·`부담임`), 팀→학년(`/^([123])학년교사$/`), 시트 행 읽기(`homeroomFromRow`: 칸 없음·허용 밖 값 → 빈 값), 저장 전 정리(`normalizeHomeroom`: 학년교사 팀이 아니거나 반이 비면 둘 다 빈 값). 세 라우트의 `toTeacher` 중복은 이번에 합치지 않고 각자 `...homeroomFromRow(row)` 한 줄만 더한다(외과적 변경).
- **서버 검증:** 역할이 허용 밖이거나, 반이 있는데 역할이 비면 400 — 시트 접근 전에 판단하므로 E2E에서 실시트 없이 확인 가능.
- **클라이언트는 필드가 없어도 동작** — 사용 안내 촬영 가짜 데이터(`guide/mock/data.json`)와 기존 E2E 응답의 교사에는 새 필드가 없다. `groupStudentsAndTeachers`는 `t.homeroomClass ?? ""`처럼 읽는다. 촬영 데이터는 고치지 않는다(칩 없음 = 기존 모습).
- **담당 반 목록**은 `/members` 페이지가 이미 받은 `studentsHook.students`(페이지 세션)에서 학년별 반 번호를 뽑아 `TeacherForm`에 prop으로 넘긴다. 팝업에서 소속 세션을 바꾸면 반·역할을 비우고, 페이지 세션과 다르면 목록은 `없음`만(저장된 값은 `(기존 값)`으로 보존).
- **칩 스타일**은 기존 토큰만: 담임 `bg-teal text-paper`, 부담임 `border-[1.5px] border-teal text-teal`, 없음 `border-dashed border-ink/30 text-ink/60`. 담임·부담임이 모두 없으면 칩을 그리지 않는다.
- 스킬 조합: `karpathy-guidelines`, `ponytail`(lite), `react-best-practices`, `test-driven-development`(Playwright 러너 있음). `design: existing`이라 `frontend-design`은 부르지 않는다.

## 작업 목록

### 1단계: 기반 (위험한 것 먼저)
- [x] 작업 1: 실시트 헤더 추가 스크립트
- [x] 작업 2: 교사 반 배정 읽기·저장 (서버)

### 체크포인트: 기반
- [x] `npx tsc --noEmit` 통과, `npm run test:e2e` 통과(기존 26개 + 400 검증)
- [x] 사용자 확인 후 다음으로 진행

### 2단계: 핵심 기능
- [x] 작업 3: 메인 출석부 반 머리 역할 칩
- [x] 작업 4: 교사 수정 팝업 담당 반·역할 입력

### 체크포인트: 핵심 기능
- [x] E2E로 시나리오 1~5·7 통과, 360px·1280px 반 머리 확인(시나리오 6)
- [x] 사용자 확인 후 다음으로 진행

### 3단계: 마무리
- [x] 작업 5: 문서 갱신

### 체크포인트: 완료
- [x] spec 성공 기준 모두 충족
- [x] `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` 통과
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 실시트 헤더 추가 스크립트

**설명:** `scripts/add-teacher-class-headers.mjs`를 `add-teacher-lunar-header.mjs` 패턴(`.env.local` 로드, googleapis)으로 만든다. Teachers 1행을 읽어 A~I가 예상 순서인지 확인하고, J·K가 비어 있으면 `Class`·`Role`을 쓴다. 이미 `Class`·`Role`이면 스킵(멱등). 예상과 다르면 현재 헤더 개수·위치만 출력하고 종료 코드 1. 머리말에 "실시트를 고친다, 배포 전에 사람이 실행" 명시. **이번 작업에서 실행하지 않는다.**

**완료 기준:**
- [x] 멱등 분기·순서 불일치 중단 분기가 코드에 있다
- [x] 머리말 주석에 목적·실행법·실시트 수정 경고가 있다

**검증:**
- [x] `node --check scripts/add-teacher-class-headers.mjs` (문법만, 실행 안 함)
- [x] 수동 확인: 코드 읽기로 두 분기 확인

**의존:** 없음
**예상 파일:** `scripts/add-teacher-class-headers.mjs`
**규모:** XS

#### 작업 2: 교사 반 배정 읽기·저장 (서버)

**설명:** `Teacher`에 `homeroomClass: string`, `homeroomRole: HomeroomRole`(`'' | '담임' | '부담임'`) 추가. `src/lib/homeroom.ts` 신설(위 설계 결정). 시트를 읽는 `toTeacher` 3곳에 `...homeroomFromRow(row)`. `teacherToRow`에 J·K 추가. POST·PUT은 본문 검증(400) → `normalizeHomeroom`으로 정리 후 저장. `TeacherForm`의 `emptyDraft`에 빈 값 두 줄(타입 통과용). E2E `tests/e2e/homeroom.spec.ts` 신설 — `request.put('/api/teachers/T-0', { 역할 '반장' })`·`{ 반 '2', 역할 '' }`가 400(시트 접근 전).

**완료 기준:**
- [x] 헤더 없는 행·허용 밖 값을 읽으면 빈 값
- [x] 학년교사가 아닌 팀·반 없음이면 저장 값이 둘 다 빈 값, 잘못된 역할은 400
- [x] `teacherToRow`가 11칸(J `Class`, K `Role`)

**검증:**
- [x] `npx tsc --noEmit`
- [x] `npm run test:e2e` (400 케이스 포함)

**의존:** 없음
**예상 파일:** `src/types/index.ts`, `src/lib/homeroom.ts`(신규), `src/app/api/teachers/route.ts`, `src/app/api/teachers/[id]/route.ts`, `src/app/api/roster/route.ts`, `src/app/api/birthdays/route.ts`, `src/components/teachers/TeacherForm.tsx`(emptyDraft 2줄), `tests/e2e/homeroom.spec.ts`(신규)
- 메모(BUILD): 일괄 치환에 python을 쓰려 했으나 Windows 스토어 바로가기뿐이라 실행되지 않아 Edit 도구로 다시 적용. E2E RED(500) → GREEN(28 통과) 확인
**규모:** M — 파일은 8개지만 roster·birthdays·TeacherForm은 1~2줄 기계적 변경이라 한 작업으로 둔다(타입을 바꾸면 함께 고쳐야 tsc가 통과)

#### 작업 3: 메인 출석부 반 머리 역할 칩

**설명:** `SubGroup`에 `homeroom?: { head: string[]; sub: string[] }` 추가. `groupStudentsAndTeachers`가 학년 반마다 같은 학년 팀(`gradeOfTeam`)·같은 반 교사를 역할별로 모아 가나다순으로 채운다(`completeTeachers` 기준). `GradeSection` 반 머리를 `flex-wrap` 행으로 바꿔 반 이름 → 담임 칩 → 부담임 칩/`부담임 없음` 칩, 출석 수는 오른쪽 `shrink-0`. 둘 다 비면 칩 없음. E2E: roster 가짜 응답(더미 이름, 반 3개: 담임+부담임 / 담임만 / 배정 없음 + 필드 없는 교사 1명)으로 시나리오 3·4·5·7, 360px에서 `scrollWidth <= clientWidth`(시나리오 6 일부).

**완료 기준:**
- [x] 시나리오 3·4·5·7의 칩 표시가 E2E로 통과
- [x] 360px에서 가로 넘침 없음
- [x] `/history`·`/members` 화면 변화 없음(`GradeSection` 미사용 확인)

**검증:**
- [x] `npm run test:e2e`, `npx tsc --noEmit`
- [x] 수동 확인: 구글 환경변수를 무효값으로 덮은 `next dev` + 가짜 응답으로 360px·1280px 스크린샷 각 1장(저장소 밖)

**의존:** 작업 2
**예상 파일:** `src/lib/group-members.ts`, `src/components/attendance/GradeSection.tsx`, `tests/e2e/homeroom.spec.ts`
**규모:** S

#### 작업 4: 교사 수정 팝업 담당 반·역할 입력

**설명:** `TeacherForm`에 `classOptions: Record<string, string[]>`(학년→반 번호, 숫자 순) prop. 팀이 학년교사일 때만 "담당 반"(`없음` + 목록, 저장 값이 목록 밖이면 `(기존 값)` option)·"역할"(담임/부담임, 반 `없음`이면 disabled) 2칸. 반을 고르면 역할 기본 `담임`, `없음`이면 역할 비움. 팀·소속을 바꾸면 둘 다 비움. 소속이 페이지 세션과 다르면 목록은 `없음`만. `/members` 페이지는 `studentsHook.students`로 `classOptions`를 `useMemo`해 넘긴다. E2E: `admin_token` + `/api/students?*`·`/api/teachers?*` 가짜 응답 → 1학년교사 교사 팝업에서 반 `2`·역할 `부담임` 저장 → PUT 본문 확인(시나리오 1), 팀을 `총무팀`으로 바꾸면 두 칸이 사라지고 본문 두 값이 빈 값(시나리오 2).

**완료 기준:**
- [x] 시나리오 1·2가 E2E로 통과
- [x] 학년교사가 아닌 팀에서는 두 칸이 렌더되지 않는다
- [x] 저장 값이 목록 밖이어도 사라지지 않는다 — 코드 확인만(`(기존 값)` option), E2E 없음
- 메모(BUILD): E2E 전체 34개 통과. 서버 로그의 hydration 경고는 변경 전 코드(stash 후 28개)에서도 같게 나와 기존 문제로 판단. 스크린샷용 dev 서버(포트 3300)가 떠 있으면 E2E 서버가 못 뜨므로 내린 뒤 실행

**검증:**
- [x] `npm run test:e2e`, `npx tsc --noEmit`
- [x] 수동 확인: 같은 무효값 `next dev`에서 팝업 360px 1장

**의존:** 작업 2
**예상 파일:** `src/components/teachers/TeacherForm.tsx`, `src/app/members/page.tsx`, `tests/e2e/homeroom.spec.ts`
**규모:** S

#### 작업 5: 문서 갱신

**설명:** `docs/architecture.md` Teachers 시트 표(`Class`·`Role`, 실시트 반영 스크립트)·`Teacher` 타입·`/` 화면 설명·폴더 구조(`lib/homeroom.ts`, `scripts/` 신규) 갱신. `docs/migration-progress.md`에 BUILD 항목, `docs/context-notes.md` 맨 위에 판단 근거(교사 쪽 배정을 택한 이유, J·K 고정, 필드 없음 허용) 추가.

**완료 기준:**
- [x] architecture 표가 코드와 일치
- [x] 개인정보·비밀값 없음

**검증:**
- [x] 수동 확인: `git diff docs/`로 실명·연락처·시트 ID 없음 확인

**의존:** 작업 3, 4
**예상 파일:** `docs/architecture.md`, `docs/migration-progress.md`, `docs/context-notes.md`
**규모:** XS

## 위험과 대응

| 위험 | 영향 | 대응 |
|------|------|------|
| 헤더 스크립트 실행 전에 배포 → 저장한 J·K 값이 헤더 없이 남아 읽히지 않음 | 중 | 스크립트를 배포 전에 실행하도록 SHIP "사람이 할 확인"에 넣는다. 읽기는 빈 값으로 처리돼 화면은 안 깨짐 |
| 실시트 A~I 헤더 순서가 예상과 다름 → 위치 기반 저장이 엉뚱한 칸에 씀 | 상 | 스크립트가 순서 불일치 시 중단(기존 저장도 같은 가정이라 이번에 새로 생기는 위험은 아님) |
| 반 머리 칩이 폰에서 넘침 | 중 | `flex-wrap` + 출석 수 `shrink-0`, E2E 360px 넘침 검사 |
| 다른 화면 캐시에서 교사 필드가 없는 데이터 | 하 | 클라이언트에서 `?? ""`로 읽음 |
| 게이트 | 하 | 화면·게이트 구성 변경 없음(메인 `session`, 팝업 `admin`) |

## 열린 질문

- 없음

## 리뷰 결과 (2026-12-06, 대상 `b6f5a4d..3997fa4`)

| # | 심각도 | 내용 | 처리 |
|---|---|---|---|
| 1 | 중요 | 저장이 J·K를 무조건 써서, 헤더 추가 전 저장한 배정이 다음 저장 때 지워지고 J·K의 다른 칸을 덮어씀 | 수정 — `readHeaderRow`로 1행 확인, J·K가 `Class`·`Role`일 때만 11칸, 아니면 9칸. 헤더 없이 반 배정을 보내면 409. 교사 저장 실패 alert(서버 문구) 추가 |
| 2 | 사소함 | 학년교사가 아닌 팀도 역할 값을 먼저 검사해 400 | 수정 — 팀·반 확인 후 역할 검사 |
| 3 | 사소함 | 반 번호 형식·길이 제한 없음 | 수정 — 1~2자리 숫자만, 아니면 400 |
| 4 | 사소함 | 교사 저장 후 메인 `roster` 캐시가 그대로 | 수정 — `useTeachers` 무효화에 `["roster"]` 추가 |

- 보안 점검: `security-review` 스킬이 `origin/HEAD` 없음으로 실행 실패 → 직접 수행. 새 입력은 `RAW` 저장이라 수식 주입 없음, 노출 정보는 교사 이름·반 번호뿐, security-checklist 4항목 이상 없음
- `simplify` 생략 — 변경이 작고 중복 지적 없음
- 수용: 담임 칩 대비(teal 배경 흰 글씨 12px, 기존 교사 카드와 같은 색)
- 재검증: E2E 37개(새 3개: 반 형식 400·비학년교사 역할·409 alert — alert 테스트는 클라이언트 수정을 되돌리면 실패 확인), tsc, build, verify-local-only-routes, verify-notes-lib 통과
- 헤더 확인 분기(9칸/11칸/409)는 실시트가 필요해 E2E 없음 — 코드 확인
