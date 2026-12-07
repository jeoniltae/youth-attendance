# 담당 교사 표시를 교사 반 배정으로 통일

- 작성일: 2026-12-07
- 상태: 승인됨
- 원래 기능: [2026-12-06-class-homeroom-teachers](../2026-12-06-class-homeroom-teachers/spec.md) (비목표 1·2번을 이번에 다룬다)

## 배경 / 문제

반별 담임·부담임 기능으로 Teachers 시트에 반 배정(`Class`·`Role`)이 생겼고 메인 출석부 반 머리에 칩으로 보인다. 그런데 담당 교사 정보가 아직 두 곳에 남아 있다.

- 학생 행의 `Teacher` 칸(자유 입력): 학생 수정 팝업의 "담당 교사" 칸, 교적부(`/registry`) 반별 칩, `/members` 학생 카드 보조 문구(이름 아래 작은 글씨)가 이 값을 쓴다. 메인 출석부 카드는 이 값을 그리지 않는다.
- Teachers 시트의 반 배정: 메인 반 머리 칩만 쓴다.

두 값이 어긋나면 화면마다 담당 교사가 다르게 보인다. 교사 쪽 데이터(학년 반은 반 배정, 새친구는 `새친구반` 팀)를 하나의 원본으로 삼는다.

## 목표

- 학생 수정 팝업의 "담당 교사" 칸을 읽기 전용으로 바꾸고 교사 쪽 데이터로 채운다.
- 교적부 반별 칩을 반 배정 기반으로 바꾸고, 새친구 탭에도 담당 칩을 붙인다.
- `/members` 학생 카드의 보조 문구를 빼고, 대신 반 머리에 메인과 같은 담임·부담임 칩을 붙인다.
- 메인 출석부·`/members`의 새친구 섹션 머리에 담당 칩을 붙인다.

## 비목표 (이번에 하지 않는 것)

- Students 시트의 `Teacher` 열은 지우지 않는다. 저장 시 기존 값을 그대로 다시 써서 보존한다(열 순서로 쓰는 `studentToRow` 구조 유지). 열 정리는 후속 작업 (대화에서 확정).
- 반 배정을 학생 `Teacher` 칸에 역으로 써 넣는 동기화는 하지 않는다.
- 새친구반 교사에게 담임·부담임 역할을 입력받지 않는다. 새친구반 교사는 1명이라 팀 소속만으로 담당을 정한다 (대화에서 확정).
- `/members` 반 머리에 `담임 미배정` 같은 관리자용 강조는 넣지 않는다. 담임이 없는 반은 운영상 생기지 않는다 (대화에서 확정). 칩 규칙은 메인과 같다.
- 사용 안내(`/guide`) 촬영 이미지는 다시 찍지 않는다.

## 사용자 시나리오

1. 관리자 → `/members` → 1학년 2반 학생 수정 팝업 → "담당 교사" 칸에 `담임 홍길동 · 부담임 김철수`가 입력 불가 상태로 보인다. 부담임이 없으면 `담임 홍길동`만.
2. 관리자 → 같은 팝업에서 반을 `3`으로 바꾼다 → "담당 교사" 칸이 1학년 3반 배정으로 바로 바뀐다. 배정이 없으면 `미배정`.
3. 관리자 → 학생 저장 → 저장 요청 본문의 `teacher`는 팝업을 열 때 받은 기존 값 그대로다(새 학생은 빈 값).
4. 관리자 → 새친구 학생 팝업 → "담당 교사" 칸에 `새친구반` 팀 교사 이름(`홍길동`)이 보인다. 없으면 `미배정`.
5. 관리자 → `/members` → 학생 카드 이름 아래 보조 문구가 없고, `1-2반` 머리 오른쪽에 메인과 같은 담임·부담임 칩이 보인다. 교사 카드 보조 문구는 그대로.
6. 교사 → 메인 출석부(`/`) → 새친구 섹션 제목 옆에 `담당 홍길동` 칩이 보인다. `/members` 새친구 섹션도 같다. 새친구반 교사가 없으면 칩을 그리지 않는다.
7. 교역자 → `/registry`(개발 서버 전용) → 1학년 탭 → 반별 칩에 `1반 담임 홍길동 · 부담임 김철수`, 배정 없는 반은 `미배정`. 새친구 탭 → `새친구반 홍길동` 칩 하나.
8. Teachers 시트에 `Class`·`Role` 헤더가 없는 응답 → 팝업은 `미배정`, 교적부 학년 칩은 `미배정`, `/members` 반 머리는 칩 없음으로 오류 없이 보인다. 새친구 담당은 팀만 보므로 그대로 보인다.

## 설계 요약

**공용 조회** (`src/lib/homeroom.ts`)
- `homeroomOf(teachers, grade, cls)` → `{ head: string[]; sub: string[] }` (이름 가나다순). 메인 `groupStudentsAndTeachers`의 `homeroomNames`를 이 함수로 바꿔 규칙을 한 곳에 모은다.
- `newFamilyTeachersOf(teachers)` → 팀이 `새친구반`인 교사 이름 목록(가나다순). 1명이 정상이지만 여럿이면 모두 보여 준다.
- `homeroomLabel(...)` → 팝업·교적부 칩용 문자열(`담임 A · 부담임 B` / `A` / `미배정`).
- 세션 구분은 따로 하지 않는다. 각 화면의 교사 목록이 이미 페이지 세션 것만 담고 있다.

**그룹 데이터** (`src/lib/group-members.ts`)
- 학생 `secondary: s.teacher` 2곳(학년 반, 새친구)을 뺀다. 이 값은 `/members` 카드만 그린다(메인 `MemberCard`는 `secondary`를 쓰지 않음).
- 새친구 `TopGroup`에 `newFamilyTeachers?: string[]`를 채운다.

**칩 컴포넌트**
- `GradeSection.tsx` 안의 `HomeroomChips`를 같은 폴더의 별도 파일로 옮겨 메인·`/members`가 함께 쓴다(모양 변경 없음).
- 새친구 담당 칩: 같은 라벨 분리형(시안 B4)으로 왼쪽 칸 `담당`, 섹션 색에 맞춰 `gold` 토큰. 새 색 없음.

**학생 수정 팝업** (`StudentForm`, `/members`, `admin` 게이트)
- `teachers: Teacher[]` prop을 받는다. `/members`가 이미 받은 `teachersHook.teachers`를 넘긴다(새 요청 없음).
- "담당 교사" `<input>`을 `readOnly`(흐린 배경)로 바꾸고 값은 draft의 학년·반으로 계산한다.
- draft의 `teacher`는 열 때 값 그대로 두어 저장 본문에 실린다. 서버 API는 바꾸지 않는다.

**교적부** (`RegistryTable`, `/registry`, `registry` 게이트, 개발 서버 전용)
- `teachers` prop 추가, `page.local.tsx`는 `useRoster`가 이미 주는 `teachers`를 넘긴다.
- 학년 탭: 반 목록은 지금처럼 그 학년 학생들의 반 번호, 칩 이름만 반 배정에서 찾는다. 새친구 탭: `새친구반` 칩 하나. 칩 모양은 지금 유지.

**버린 안**
- 팝업 칸을 아예 없애기: 반을 고칠 때 담당 교사를 확인할 곳이 사라짐.
- `/members` 카드 보조 문구를 담임 이름으로 바꾸기: 반 머리 칩과 중복.
- `/members` 칩을 눌러 교사 팝업 열기: 한 반에 교사가 2명이라 대상이 애매하고, 교사 카드가 같은 화면에 있음.

## 영향 범위

- **시트·타입·API:** 변경 없음 (Students `Teacher` 열 보존)
- **유틸:** `src/lib/homeroom.ts`(조회·표시 함수), `src/lib/group-members.ts`(조회 함수 사용, 학생 `secondary` 제거, 새친구 담당)
- **화면:** 메인 `src/components/attendance/GradeSection.tsx`(`session` 게이트) + 칩 컴포넌트 분리, `src/app/members/page.tsx`·`src/components/students/StudentForm.tsx`(`admin` 게이트), `src/components/registry/RegistryTable.tsx`·`src/app/registry/page.local.tsx`(`registry` 게이트, 개발 서버 전용). 게이트 구성 변경 없음.
- **테스트:** `tests/e2e/homeroom.spec.ts`에 팝업 표시·반 변경 반영·저장 본문 `teacher` 보존·`/members` 반 머리 칩·보조 문구 없음·메인 새친구 칩 추가. 교적부는 E2E 서버(`next dev`)에 라우트가 있으면 E2E, 아니면 무효 환경변수 dev 서버 화면 확인.
- **문서:** `docs/architecture.md`(화면 설명), `docs/migration-progress.md`, `docs/context-notes.md`

## 성공 기준

- [ ] 학생 팝업 "담당 교사" 칸이 읽기 전용이고 학년·반 배정(없으면 `미배정`)을 보이며, 반을 바꾸면 즉시 바뀐다 (E2E)
- [ ] 새친구 학생 팝업에 `새친구반` 교사 이름이 보인다 (E2E)
- [ ] 학생 저장 본문의 `teacher`가 열 때 값과 같다 (E2E)
- [ ] `/members` 학생 카드에 보조 문구가 없고, 반 머리에 메인과 같은 칩이 보인다 (E2E)
- [ ] 메인·`/members` 새친구 섹션에 `담당` 칩이 보인다 (E2E)
- [ ] 교적부 학년 탭 칩이 반 배정 기반이고 새친구 탭에 담당 칩이 있다 (E2E 또는 화면 확인)
- [ ] 메인 반 머리 칩이 이전과 같다 (기존 E2E `homeroom.spec` 통과)
- [ ] 반 배정 필드가 없는 응답에서도 오류가 없다 (E2E 가짜 응답)
- [ ] 360px에서 새친구 섹션 머리가 가로로 넘치지 않는다 (화면 확인)
- [ ] `npm run test:e2e`·`npx tsc --noEmit`·`npm run build`·`node scripts/verify-local-only-routes.mjs` 통과

## 열린 질문

- 없음.
