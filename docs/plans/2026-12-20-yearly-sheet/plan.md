# 구현 계획: 연도별 시트 운영 1단계 — 1/1 자동 전환과 새해 시트 준비

- spec: ./spec.md (`docs/plans/2026-12-20-yearly-sheet/spec.md`, 2026-12-21 승인)
- 상태: 완료 (2026-12-21 SHIP GO, `0d47b77`, [verify.md](./verify.md)) — 남은 일은 [human-tasks.md](./human-tasks.md)
- 사람이 할 일: ./human-tasks.md (2027 시트 준비·배포·전환 확인 체크리스트)
- 브랜치: `feature/yearly-sheet` (`dev`에서). 배포 ① 12/26(토), 배포 ② 12/28~30

## Context

학년이 1/1에 올라가 출석부는 해마다 새 스프레드시트를 쓴다. 지금은 `GOOGLE_SPREADSHEET_ID` 하나만 읽어 1/1에 사람이 Vercel 환경변수를 바꾸고 재배포해야 하고, 새해 시트도 "사본 복제 후 데이터 지우기"로 손으로 만든다. 이번 작업으로 연도→시트 매핑(`GOOGLE_SPREADSHEET_IDS`)을 두어 1/1 00:00 KST에 자동 전환하고, 지난해 시트에는 쓰지 못하게 하며, `prepare-next-year` 스크립트로 새해 시트를 준비·검사하고, `/members?year=2027`로 반 편성을 미리 본다. 12/25 성탄절 예배에는 배포하지 않고 12/26에 배포 ①(코드만, 매핑 없음 → 지금과 같은 동작)을 낸다.

## 설계 결정

1. **쓰기는 항상 "쓰기 시트"(올해) 하나에만, 읽기만 선택적으로 연도를 받는다** — spec의 "읽기/쓰기 객체 분리"를 더 작은 변경으로 바꾼 것(승인 필요).
   - 동인: 12/26까지 4일, 회귀 위험 최소화, "지난해 시트에 쓰지 못함" 보장.
   - 근거: 시트 ID를 쓰는 곳은 `src/lib/sheets.ts`뿐이다(`SPREADSHEET_ID` 참조가 이 파일 밖에 없음). 쓰기 함수(`appendRow`·`updateRow`·`updateCells`·`updateRowsCells`·`retireRowsWhere`·`deleteRowsWhere`·`deleteRow`)가 연도 인자를 받지 않으면 지난해 시트에 쓰는 코드는 존재할 수 없다.
   - 버린 안: `sheetDb(year)`/`writableDb()` 객체를 17개 라우트에 주입 — 같은 보장인데 변경 파일이 17개로 늘고 BUILD 시간을 잡아먹는다.
   - 대가: 읽기 연도를 빠뜨려도 컴파일이 막지 않는다 → 작업 4에서 날짜를 받는 라우트를 목록으로 못 박고 grep으로 확인.
2. **연도 해석은 순수 함수 `src/lib/sheet-year.ts`** (import 없음 — `notes-period.ts`처럼 Node 스크립트가 바로 불러온다, `scripts/verify-notes-lib.mjs:7` 패턴). "지금"을 인자로 받아 날짜 주입 테스트가 가능하다. KST 연도는 `Intl` 없이 UTC+9 산술로 계산한다.
3. **매핑 규칙**: `GOOGLE_SPREADSHEET_IDS`(JSON) 없음 → `GOOGLE_SPREADSHEET_ID`를 올해 시트로(지금과 동일). JSON이 깨졌으면 `console.error` 후 `GOOGLE_SPREADSHEET_ID`로(배포 ②의 오타가 운영 중단이 되지 않게). 쓰기 시트 = 매핑의 KST 올해, 없으면 가장 최근 연도 + `console.warn`. 지정 연도 읽기가 매핑에 없으면 `SheetYearNotFoundError` → 라우트 404. 단 **매핑이 없거나 깨졌으면 지정 연도와 상관없이 `GOOGLE_SPREADSHEET_ID` 한 시트를 읽는다**(`readSheetId`, 12/21 BUILD 보완) — 배포 ② 없이 1/1이 와도 메인의 12/27 조회가 404가 되지 않게.
4. **날짜가 든 쓰기의 가드**: 출석 토글(`POST /api/attendance`, `/members` 지난 출석 수정 포함)·말씀노트 저장(`POST /api/notes/class`)은 날짜 연도 ≠ KST 올해면 403(시트 호출 전). 403은 인증 만료(401) 처리와 겹치지 않는다(`src/api/http.ts`). 날짜가 없는 쓰기(학생·교사 CRUD, 장결 지정·해제 — 지정일은 최근 예배일)는 쓰기 시트로만 가므로 가드가 필요 없다.
5. **날짜가 든 읽기**는 그 날짜의 연도 시트: `GET /api/attendance`(`date`), `GET /api/attendance/range`(`to`의 연도 — 화면이 올해 안으로 제한, `src/lib/attendance-range.ts`), `GET /api/notes/class`(`date`), `GET /api/notes/summary`(`period`). `?year=`는 `GET /api/students`·`GET /api/teachers`만.
6. **ID 생성**은 `src/lib/member-id.ts`(연도 인자, 순수 함수)로 옮기고 라우트는 KST 올해를 넘긴다(`src/app/api/students/route.ts:48`·`teachers/route.ts:50`의 UTC 버그 수정). `--fill-ids`가 같은 함수를 쓴다.
7. **시트 헤더 스키마는 `scripts/sheet-schema.mjs` 하나**를 `verify-sheets.mjs`와 `prepare-next-year`가 공유한다. Teachers는 11칸(`Class`·`Role` 포함 — 지금 `verify-sheets.mjs`의 9칸 목록을 바로잡음).
8. **`prepare-next-year`는 순수 로직(`scripts/prepare-next-year-lib.mjs`)과 시트 입출력(CLI)을 나눈다** — `student-notes-lib.mjs`·`export-registry-lib.mjs`와 같은 패턴. 순수 로직은 가짜 데이터로 검사, CLI는 사람이 실시트에서 실행.
9. **`/members` 미리보기**: 클라이언트 페이지라 `useSearchParams`로 `year`를 읽는다(Next 16 문서 `node_modules/next/dist/docs/`에서 Suspense 요구사항을 BUILD 때 확인). queryKey `["students", session, year]` — 기존 `["students"]` 접두 무효화는 그대로 맞는다.

## 작업 목록

### 1단계: 기반 (위험한 리팩터링을 앞에)
- [x] 작업 1: `sheet-year.ts` 순수 함수와 날짜 주입 검사
- [x] 작업 2: `sheets.ts`를 연도 해석기 경유로 (매핑 없으면 지금과 동일)
- [x] 작업 3: `member-id.ts`와 KST 연도 ID

### 체크포인트: 기반
- [x] `node scripts/verify-sheet-year.mjs` · `npm run test:e2e` · `npx tsc --noEmit` · `npm run build` 통과
- [x] 매핑 없는 상태에서 기존 E2E 전부 통과(= 배포 ① 무변화의 근거) — 172개 중 171 통과, `guide.spec.ts` 캡처 스켈레톤 1건은 단독 3회 반복 통과(타이밍 불안정, 이번 변경과 무관). 2026-12-21

### 2단계: 새해 시트 준비 (사람이 로컬에서 먼저 쓸 수 있게 앞당김)
- [x] 작업 4: 공용 스키마와 `prepare-next-year` 순수 로직
- [x] 작업 5: `prepare-next-year.mjs` CLI(준비·`--fill-ids`·`--check`)
- [x] 작업 5b: `--import-classes` — 표준 반 편성 엑셀을 2027 시트에 반영 (12/21 추가) — 표준 형식에 선택 열 `팀` 추가(총무팀·예배지원팀 등 학년 없는 교사용, 비면 학년으로 정함)

### 체크포인트: 새해 시트 준비
- [x] `node scripts/verify-prepare-next-year.mjs` 통과
- [ ] (사람+Claude) 반 편성 엑셀(오전·오후, 형식 다름)을 받으면 저장소 밖에서 표준 형식 엑셀로 변환 — 아래 "반 편성 엑셀 변환" 참고
- [ ] (사람) 빈 2027 시트로 dry-run → `--apply` → `--import-classes`(dry-run → `--apply`) → `--fill-ids` → `--check` 실행 가능 — 사용자 확인 후 다음으로

### 3단계: 날짜 경로·미리보기
- [x] 작업 6: 날짜가 든 읽기·쓰기 라우트의 연도 처리와 쓰기 가드 — 검사: `scripts/verify-yearly-routes.mjs`(실제 라우트 + 시트 ID별 메모리 시트), E2E 저장 실패 테스트를 500·403으로
- [x] 작업 7: `/members?year=` 읽기 전용 미리보기 — 매핑이 없으면 올해만(`hasSheetForYear`), 미리보기 4xx는 재시도 없이 안내, Suspense로 감싸 정적 빌드 유지

### 체크포인트: 날짜 경로·미리보기
- [x] 전체 검증 순서 통과, 미리보기 E2E(직접 진입·다른 화면 거쳐 진입) — E2E 180개 전부 통과(미리보기 7개 포함), tsc·build·local-only·순수 검사 6개 통과. 2026-12-21
- [ ] (사람) 로컬 개발 서버에서 `/members?year=2027` 확인

### 4단계: 스크립트·문서
- [x] 작업 8: 현역 스크립트 8개의 시트 고르기(매핑·`--year`) — 고른 연도를 첫 줄에 출력, update-student-notes는 미리보기·적용 연도가 다르면 거절, 스킬 문서 2개에 `--year` 안내
- [x] 작업 9: `docs/yearly-sheet-operation.md` 전면 개정 — 6개 절 + 다음 단계, 1월 `GOOGLE_SPREADSHEET_ID` 교체 단계 추가(human-tasks 10에도), migration-progress의 옛 절 참조 1줄 수정
- [x] 작업 10: 환경변수·규칙 문서 갱신

### 체크포인트: 완료
- [x] `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` + 순수 검사 스크립트 통과 — E2E 180개 + 미리보기 1개 추가(다른 화면의 `?year=` 무시), 순수 검사 8개. 2026-12-21
- [x] spec 성공 기준 중 자동 항목 전부 충족 — 단 CLI 안의 가드(새해 시트에 데이터 있으면 중단·1월 인자 없이 중단·dry-run은 쓰지 않음)는 코드 경로로만 확인, 실시트 실행은 사람 몫(human-tasks 2~4)
- [x] REVIEW 준비됨 (`regression-check`는 VERIFY에서)

## 작업 상세

#### 작업 1: `sheet-year.ts` 순수 함수와 날짜 주입 검사
**설명:** `kstYear(now)`, `parseSheetMap(json, fallbackId)`, `writableYear(map, now)`, `spreadsheetIdFor(map, year, now)`, `yearOfDate('YYYY-MM-DD')`, `isWritableDate(date, now)`, 스크립트용 `yearArg(argv)`를 만든다. 다른 파일을 import하지 않는다.
**완료 기준:**
- [ ] 2026-12-31T14:59Z(=23:59 KST) → 2026, 2026-12-31T15:00Z → 2027. `2026-12-25`는 2026-12-25 KST에 쓰기 허용
- [ ] 매핑 없음 → fallback ID, 깨진 JSON → fallback + 오류 표시, 올해 없음 → 최근 연도, 지정 연도 없음 → `SheetYearNotFoundError`
**검증:**
- [ ] `node scripts/verify-sheet-year.mjs` (신규, 실시트 미접속)
- [ ] 수동 확인: 해당 없음
**의존:** 없음
**예상 파일:** `src/lib/sheet-year.ts`, `scripts/verify-sheet-year.mjs`
**규모:** S

#### 작업 2: `sheets.ts`를 연도 해석기 경유로
**설명:** `SPREADSHEET_ID` 상수를 없애고 읽기 함수(`readSheet`·`readSheets`·`readHeaderRow`·`findRowNumber`)는 선택 인자 `{ year }`, 쓰기 함수는 항상 쓰기 시트 ID를 쓴다. 매핑은 요청마다 `process.env`에서 읽는다(테스트·Preview 환경 차이 반영). `playwright.config.ts`의 무효값 덮기에 `GOOGLE_SPREADSHEET_IDS`를 추가한다.
**완료 기준:**
- [ ] 라우트 코드 변경 없이 기존 동작 그대로(호출 시그니처 하위호환)
- [ ] 쓰기 함수에 연도를 넘길 방법이 없다(타입)
- [ ] E2E 서버가 `.env.local`의 실제 매핑을 받지 않는다
**검증:**
- [ ] `npx tsc --noEmit` · `npm run test:e2e` · `npm run build`
- [ ] 수동 확인: `grep -rn "SPREADSHEET_ID" src` 결과가 `sheets.ts`·`sheet-year.ts`뿐
**의존:** 작업 1
**예상 파일:** `src/lib/sheets.ts`, `playwright.config.ts`
**규모:** S

#### 작업 3: `member-id.ts`와 KST 연도 ID
**설명:** `generateStudentId(year, grade, cls, rows)`·`generateTeacherId(year, rows)`를 순수 함수로 옮기고, 두 라우트가 `kstYear(new Date())`를 넘긴다.
**완료 기준:**
- [ ] 2027-01-01T00:30 KST(UTC 12/31)에 `2027-…`·`T-2027-…`
- [ ] 반이 비면 `0`, 같은 접두어 최대값+1 — 기존 규칙과 같은 결과
**검증:**
- [ ] `node scripts/verify-sheet-year.mjs`(ID 케이스 추가) · `npx tsc --noEmit` · `npm run test:e2e`
- [ ] 수동 확인: 해당 없음
**의존:** 작업 1
**예상 파일:** `src/lib/member-id.ts`, `src/app/api/students/route.ts`, `src/app/api/teachers/route.ts`, `scripts/verify-sheet-year.mjs`
**규모:** S

#### 작업 4: 공용 스키마와 `prepare-next-year` 순수 로직
**설명:** `scripts/sheet-schema.mjs`(Students 16·Teachers 11·Attendance·SermonNotes 헤더)를 만들고 `verify-sheets.mjs`가 쓰게 한다. `prepare-next-year-lib.mjs`에 `promoteStudents`(1→2, 2→3, 3학년 제외, 새친구 유지, 반·담임 이름(`Teacher`)·출석률 비움(12/21 사용자 결정), ID·장결지정일 유지), `resetTeachers`(`Class`·`Role` 비움), `fillIds`(빈 ID만, 반 빈 학생 건너뜀, 중복 의심 경고), `checkSheet`(헤더, 반별 요약, 장결자 반 없음=정상/반 미배정=경고, ID 빈 행=실패·중복, 장결지정일 형식·새해 날짜, 올해 시트에만 있는 학생)를 둔다.
**완료 기준:**
- [ ] 더미 명단(홍길동 등)으로 진급·제외·유지 규칙이 기대값과 같다
- [ ] `fillIds`가 기존 ID를 바꾸지 않고 `member-id.ts`와 같은 ID를 만든다
- [ ] `checkSheet`가 ID 빈 행에서 실패, 장결자 반 없음은 실패 아님
**검증:**
- [ ] `node scripts/verify-prepare-next-year.mjs` (신규, 가짜 데이터)
- [ ] 수동 확인: (사람) `node scripts/verify-sheets.mjs`가 운영 시트에서 Teachers 11칸을 통과 — 사용자 요청 시에만
**의존:** 작업 3
**예상 파일:** `scripts/sheet-schema.mjs`, `scripts/verify-sheets.mjs`, `scripts/prepare-next-year-lib.mjs`, `scripts/verify-prepare-next-year.mjs`
**규모:** M

#### 작업 5: `prepare-next-year.mjs` CLI
**설명:** 인자 없으면 `from`=KST 올해·`to`=+1(1월이면 중단), 기본 dry-run, `--apply`·`--fill-ids`·`--check`·`--allow-empty-class`·`--from`/`--to`. 시작할 때 연도와 두 시트의 제목(ID는 출력하지 않음)을 보여 준다. 탭이 없으면 만들고, 쓰기는 `valueInputOption: 'RAW'`. 머리말에 실시트 접속·사람 실행을 밝힌다.
**완료 기준:**
- [ ] `from`·`to` 시트 ID가 같거나 대상에 데이터 행이 있으면 쓰기 전에 중단
- [ ] dry-run은 쓰기 API를 호출하지 않는다(코드 경로로 분리)
- [ ] `--check`는 실패 시 종료 코드 1
**검증:**
- [ ] `node --check scripts/prepare-next-year.mjs` · `node scripts/verify-prepare-next-year.mjs`
- [ ] 수동 확인: (사람) 빈 2027 시트로 dry-run → `--apply` → `--fill-ids` → `--check`
**의존:** 작업 4
**예상 파일:** `scripts/prepare-next-year.mjs`
**규모:** M

#### 작업 5b: `--import-classes` — 표준 반 편성 엑셀 반영 (12/21 추가)
**설명:** `prepare-next-year --import-classes <표준 엑셀 경로>`. 표준 형식(한 시트, 열: `세션 · 학년 · 반 · 이름 · 구분(학생/교사) · 역할(담임/부담임)`)만 읽는다 — 해마다 이 형식으로 만들어 넣는다. 2027 시트(`to`)와 세션·학년·이름으로 맞춘다. 기본 dry-run, `--apply`로 쓴다. 매칭·분류는 `prepare-next-year-lib.mjs`의 순수 함수(`planClassImport`)로 두고 가짜 데이터로 검사한다. 엑셀 읽기는 이미 devDependency인 `exceljs`(`export-registry`가 사용).
- 학생: 한 명과 맞으면 `Class`를 채운다. 교사(구분=교사): 이름·세션으로 맞으면 `Team`(`<학년>학년교사`)·`Class`·`Role`을 채운다.
- 엑셀에만 있는 사람(새 1학년·새 교사 — 이 엑셀에 들어 있음, 12/21 확인): 기본은 "새 행 후보"로 보고만 하고, `--add-new`를 줄 때만 ID 빈 새 행으로 추가한다(뒤이어 `--fill-ids`). 이름 오타가 새 사람으로 둔갑해 중복이 생기는 것을 막기 위해 기본은 추가하지 않는다.
- 동명이인(세션·학년·이름이 같은 시트 행이 둘 이상)은 반영하지 않고 보고한다.
- 시트에만 있는 사람: 학생은 "반 미배정"으로, 교사는 "연임 안 함 후보"로 보고만 한다(지우기는 사람이 시트에서).
- 장결자(`장결지정일` 있음)가 엑셀에 반과 함께 나오면 반영하지 않고 "장결자인데 반 편성에 있음 — 해제 대상인지 확인"으로 보고한다(장결자는 반 편성에서 제외한다는 결정 13). 실제 엑셀에 장결자가 있는지는 파일을 받아 확인(열린 질문).
- 이미 반이 채워진 행을 다른 반으로 바꾸게 되면 덮어쓰지 않고 보고한다(손으로 고친 값 보호). 쓰기는 RAW, 바꿀 칸만 batchUpdate 한 번.
**완료 기준:**
- [ ] 가짜 데이터로 매칭·새 행 후보·동명이인·장결자·기존 반 충돌이 각각 기대대로 분류된다
- [ ] dry-run은 쓰지 않고, `--apply`는 분류된 "반영" 항목만 쓴다. `--add-new` 없이는 새 행을 만들지 않는다
- [ ] 표준 형식이 아닌 엑셀(열 이름 불일치)은 읽기 전에 중단한다
**검증:**
- [ ] `node scripts/verify-prepare-next-year.mjs`(import 케이스 추가) · `node --check scripts/prepare-next-year.mjs`
- [ ] 수동 확인: (사람) 표준 엑셀로 dry-run 보고를 읽고 `--apply`
**의존:** 작업 5
**예상 파일:** `scripts/prepare-next-year-lib.mjs`, `scripts/prepare-next-year.mjs`, `scripts/verify-prepare-next-year.mjs`
**규모:** M

#### 반 편성 엑셀 변환 (저장소 밖, 이번 한 번 — 사람+Claude)
- 오전·오후 엑셀(형식이 서로 다름)을 받으면 Claude가 읽고 위 표준 형식 엑셀 하나로 합친다. 실제 학생 정보라 변환 코드는 스크래치 폴더, 결과는 바탕화면 — 저장소에 넣지 않고 커밋하지 않는다. 결과 파일은 열지 않는다(`registry-export`와 같은 방침).
- 변환 후 반별 인원 요약과 애매한 행(이름·반 판독 불가 등)을 대화로 보여 주고, 사용자가 결과 엑셀을 확인한다.
- 원본 파일은 아직 받지 못함(12/21). 받으면 진행한다. BUILD는 작업 5b를 원본과 무관하게 표준 형식 기준으로 먼저 만든다.
- 실제 반영은 배포 ①·②와 무관한 로컬 작업이다. 마감: 목표 배포 ② 전(12/28~30, 운영 미리보기 최종 확인의 전제), 최후선 12/31(늦어도 1/3 첫 주일 전 완료). 일정 표는 로컬 계획 파일(`~/.claude/plans/yearly-sheet-operation.md`, 저장소 밖).

#### 작업 6: 날짜가 든 라우트의 연도 처리와 쓰기 가드
**설명:** 설계 결정 4·5대로 `attendance`(GET·POST), `attendance/range`, `notes/class`(GET·POST), `notes/summary`를 고친다. 매핑에 없는 연도는 404, 지난해 날짜 쓰기는 403(시트 호출 전). 빈 Attendance 시트 응답 E2E를 추가한다.
**완료 기준:**
- [ ] 날짜 연도 ≠ 올해인 출석·말씀노트 저장은 403이고 시트를 부르지 않는다
- [ ] 위 4개 라우트의 모든 읽기 호출이 날짜(또는 기간)의 연도를 넘긴다
- [ ] 매핑 없는 상태에서 동작이 지금과 같다
**검증:**
- [ ] `npm run test:e2e` · `npx tsc --noEmit`
- [ ] 수동 확인: `grep -n "readSheet\|readSheets" src/app/api/{attendance,notes}` 결과마다 `year` 인자 확인
**의존:** 작업 2
**예상 파일:** `src/app/api/attendance/route.ts`, `src/app/api/attendance/range/route.ts`, `src/app/api/notes/class/route.ts`, `src/app/api/notes/summary/route.ts`, `tests/e2e/attendance.spec.ts`
**규모:** M

#### 작업 7: `/members?year=` 읽기 전용 미리보기
**설명:** `GET /api/students`·`GET /api/teachers`가 `year`를 받는다(숫자 아님 400, 매핑 없음 404). `src/api/students.ts`·`teachers.ts`와 `useStudents`·`useTeachers`가 `year`를 queryKey에 넣는다. `/members`는 `year`가 올해가 아니면 "2027 · 미리보기(읽기 전용)" 배지를 보이고 등록 버튼·교사 현황·말씀노트·장결자 링크·1년 통계·카드 수정 팝업을 렌더하지 않는다(요청도 없음). 404면 안내 문구. 게이트 렌더 차단 규칙 그대로.
**완료 기준:**
- [ ] 미리보기에서 쓰기·통계·장결 UI가 없고 그 API 요청이 나가지 않는다
- [ ] 다른 화면에 `?year=`를 붙여도 올해를 보여 준다
- [ ] 주소창 직접 진입·다른 화면 거쳐 진입 모두 게이트가 렌더를 막는다
**검증:**
- [ ] `npm run test:e2e`(신규 `tests/e2e/members-preview.spec.ts` — `page.route` 가짜 응답) · `npx tsc --noEmit` · `npm run build`
- [ ] 수동 확인: (사람) 로컬 개발 서버(`.env.local` 매핑)에서 `/members?year=2027`
**의존:** 작업 2
**예상 파일:** `src/app/api/students/route.ts`, `src/app/api/teachers/route.ts`, `src/api/students.ts`·`src/api/teachers.ts`, `src/hooks/useStudents.ts`·`useTeachers.ts`, `src/app/members/page.tsx`, `tests/e2e/members-preview.spec.ts`
**규모:** M (파일 7개지만 API 클라이언트·훅은 한두 줄씩 — 넘치면 API(7a)와 화면(7b)으로 쪼갠다)

#### 작업 8: 현역 스크립트의 시트 고르기
**설명:** `update-student-notes`·`export-registry`·`verify-sheets`·`verify-data`·`verify-read-api`·`verify-write-api`·`verify-notes-api`·`print-notes-qr-urls`가 `env.GOOGLE_SPREADSHEET_ID` 대신 `spreadsheetIdFor(parseSheetMap(...), yearArg(argv) ?? kstYear(now))`를 쓴다. 위치 인자를 쓰는 두 스크립트(`verify-notes-api`·`print-notes-qr-urls`)는 `--year`를 위치 인자와 겹치지 않게 처리한다. 일회성 스크립트는 건드리지 않는다. 고른 연도를 한 줄 출력한다.
**완료 기준:**
- [ ] 매핑 없으면 지금과 같은 시트, 매핑 있으면 KST 올해, `--year 2026`이면 2026
- [ ] 8개 모두 `node --check` 통과
**검증:**
- [ ] `node --check scripts/<각 파일>.mjs` · `node scripts/verify-sheet-year.mjs`(`yearArg` 케이스)
- [ ] 수동 확인: 실시트 실행은 하지 않는다(사람 몫)
**의존:** 작업 1
**예상 파일:** 위 스크립트 8개 — 각 1~3줄 (파일 수가 많지만 같은 패턴 한 줄 교체라 S로 본다. 넘치면 4개씩 쪼갠다)
**규모:** S

#### 작업 9: `docs/yearly-sheet-operation.md` 전면 개정
**설명:** spec 영향 범위의 6개 절(왜 연도별 시트 / 동작 원리 / 날짜별 체크리스트 / 이월 규칙 / 정상인 것 / 문제가 생기면)로 다시 쓴다. 옛 "사본 복제·1/1 수동 교체" 절차는 남기지 않는다. "장결자 옮기기"의 이유는 유지하고 P열 형식 확인은 `--check`로 바꾼다.
**완료 기준:**
- [ ] 6개 절이 있고 옛 절차 문장이 없다
- [ ] 명령이 작업 5·8의 실제 옵션과 같다
**검증:**
- [ ] 수동 확인: 문서의 명령·옵션을 `prepare-next-year.mjs` 도움말과 대조
**의존:** 작업 5, 8
**예상 파일:** `docs/yearly-sheet-operation.md`
**규모:** S

#### 작업 10: 환경변수·규칙 문서 갱신
**설명:** `docs/architecture.md` 환경변수 표(`GOOGLE_SPREADSHEET_IDS`), `.env.local.example`, `docs/security-checklist.md`(Vercel 등록 목록), `AGENTS.md` 순수 함수 스크립트 목록(`verify-sheet-year.mjs`·`verify-prepare-next-year.mjs`·`prepare-next-year-lib.mjs`·`sheet-schema.mjs`·`verify-yearly-routes.mjs`), 장결자 spec "범위 밖"에 이 기능 링크. (API·화면·폴더 구조·`context-notes`·`migration-progress`는 1월 — spec 결정)
**완료 기준:**
- [ ] 다섯 문서에 새 환경변수·스크립트가 반영
- [ ] 실제 시트 ID 등 비밀값이 없다
**검증:**
- [ ] 수동 확인: `docs/security-checklist.md` 기준 점검
**의존:** 작업 1~8
**예상 파일:** `docs/architecture.md`, `.env.local.example`, `docs/security-checklist.md`, `AGENTS.md`, `docs/plans/2026-12-16-long-absentees/spec.md`
**규모:** S

## 위험과 대응

| 위험 | 영향 | 대응 |
|------|------|------|
| `sheets.ts` 리팩터링으로 출석 토글이 깨짐 | 상 | 호출 시그니처 하위호환(작업 2), 매핑 없음 = 지금과 같은 ID(작업 1 검사), 기존 E2E 전부, 12/27 주일 사람 확인, Vercel 이전 배포로 즉시 되돌리기 |
| 날짜가 든 읽기에서 연도를 빠뜨림(1월에 3기 집계가 빈 결과) | 중 | 작업 6에서 라우트 4개를 못 박고 grep 확인, 1월 2단계 아카이브 때 재점검 |
| KST 경계 계산 오류 | 상 | UTC 입력으로 날짜 주입 검사(작업 1), 1/1~1/2 사람 읽기 확인 |
| `prepare --apply`가 엉뚱한 시트에 씀 | 상 | `from`=`to` ID면 중단, 대상에 데이터 있으면 중단, 시트 제목 출력, 기본 dry-run, 현재 시트는 읽기만 |
| 장결지정일이 날짜로 자동 변환 | 중 | RAW 쓰기, `--check` 형식 경고 |
| 반 편성 엑셀 반영에서 이름 오타·동명이인으로 잘못된 반·중복 행 | 상 | 표준 형식으로 먼저 통일·사용자 확인, 기본 dry-run, 동명이인·기존 반 충돌은 반영하지 않고 보고, 새 행은 `--add-new`일 때만, 반영 뒤 `--check`와 `/members?year=2027`의 "확인 필요" 그룹 |

**사전 부검 (배포 뒤 실패했다면)**
1. 배포 ② 직후 출석이 안 됨 — 원인: Vercel 매핑 JSON 오타. 대응: 깨진 JSON은 `GOOGLE_SPREADSHEET_ID`로 계속(설계 3), 배포 ② 전 `--check`가 매핑을 파싱. 잡는 곳: 작업 1 검사(깨진 JSON 케이스), 배포 ② 후 운영 `/members?year=2027` 확인.
2. 1/3 첫 주일 체크가 2026 시트에 기록됨 — 원인: KST 대신 UTC 연도·또는 쓰기 시트 fallback. 대응: 작업 1 경계 검사, 1/3 예배 전 관리자 첫 쓰기 확인(2027 Attendance에 행 생성)에서 잡는다.
3. 1월 `student-notes`가 2026 시트를 고침 — 원인: 스크립트가 옛 변수를 읽음. 대응: 작업 8에서 고른 연도를 출력, `grep -n "GOOGLE_SPREADSHEET_ID" scripts`로 남은 곳이 fallback과 일회성 스크립트뿐인지 확인.

## 검토 기록
- 반론: "읽기 연도를 선택 인자로 두면 빠뜨려도 컴파일이 안 막는다" → 쓰기 안전(핵심 보장)은 타입으로 지키고, 읽기 누락은 날짜를 받는 4개 라우트로 범위가 닫혀 grep으로 확인 가능해 받아들였다. 대가는 2단계 아카이브 때 같은 점검을 다시 해야 한다는 것.
- 고친 것: 작업 7·8의 파일 수 초과를 "넘치면 쪼갠다" 기준으로 명시, 위험 대응을 구체 장치(중단 조건·검사 케이스)로 바꿈, `verify-sheets.mjs` Teachers 9칸 오류를 작업 4에 포함.
- 남긴 것: spec의 "읽기/쓰기 객체 분리"를 설계 1로 바꾼 것 — 승인 시 spec 설계 요약을 고친다.

## 열린 질문
- 설계 1의 spec 변경은 이 계획 승인으로 확정
- 반 편성 엑셀에 장결자가 들어 있는지 — 원본 파일을 받아 확인. 들어 있으면 작업 5b의 "장결자 보고"대로 처리하고, 해제할지는 사용자가 정한다
- 교사의 엑셀 표기(팀·역할 표기 방식)가 표준 형식으로 옮겨지는지 — 원본을 보고 변환 단계에서 정한다

## 검증 (전체)
- 자동: `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs`, 그리고 `node scripts/verify-sheet-year.mjs`·`node scripts/verify-prepare-next-year.mjs`·기존 `verify-notes-lib`·`verify-service-dates`·`verify-absence`
- VERIFY 단계: `regression-check` 스킬(실시트 미접속)
- 사람: 2027 시트 준비 전 과정(로컬), 로컬 `/members?year=2027`, 12/27 주일, 배포 ② 후 운영 미리보기, 1/1~1/2 읽기, 1/3 첫 쓰기
- BUILD 첫 동작: 이 계획을 `docs/plans/2026-12-20-yearly-sheet/plan.md`로 옮긴다
