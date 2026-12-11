# 구현 계획: 교적부 엑셀 저장 스킬

- spec: ./spec.md
- 상태: 완료 (2026-12-11 SHIP — deploy-gate GO `093e280`. 이력: 리뷰 완료 — 6건 수정·1건 수용, 검증 완료 `594fb66`)

## 개요

사용자가 요청하면 교적부(`/registry`)와 같은 컬럼의 `.xlsx`를 바탕화면에 만드는 스킬을 추가한다. 스크립트가 `.env.local`로 Students·Attendance 탭을 읽기만 하고, 화면 유틸(`.ts`)을 그대로 import해 숫자를 맞춘다. 세션·학년 범위와 세션별 파일 나누기(`--split`)를 받는다. 앱 코드·시트·API는 바꾸지 않는다.

## 설계 결정

- **스크립트를 셋으로 나눈다.** 시트 접속과 파일 쓰기는 `export-registry.mjs`에만 두고, 계산·변환은 순수 함수 `export-registry-lib.mjs`에 둔다. `verify-export-registry.mjs`는 lib만 import해 실시트 없이 돈다. `student-notes-lib.mjs`·`update-student-notes.mjs`와 같은 구조다.
- **화면 유틸은 `.ts`를 그대로 import한다.** `src/lib/attendance-grade.ts`·`date.ts`·`phone.ts`는 다른 파일을 import하지 않아 Node 24 type stripping으로 바로 읽힌다(spec 확인). 경로는 `../src/lib/xxx.ts`처럼 확장자까지 쓴다. `@/` 별칭은 쓰지 않는다. 작업 1에서 이 세 파일이 저장소 안에서 실제로 import되는지 먼저 확인하고, 실패하면 진행을 멈추고 대안(해당 함수만 lib에 옮기고 verify로 묶기)을 사용자에게 묻는다.
- **집계 두 함수만 옮겨 적는다.** `countByMember`·`countServiceDays`는 `src/app/api/stats/rates/route.local.ts` 안에 있고 그 파일은 `next/server`·`@/lib`를 import해서 스크립트가 불러올 수 없다. lib에 같은 규칙으로 옮기고 양쪽에 "같은 규칙을 쓰는 곳" 주석을 단다. 기준일 계산(한국 시간 오늘, 1년 전, 올해 반기 경계)도 라우트와 같은 식으로 옮긴다. verify의 기대값은 라우트 규칙(Status `출석`, 날짜 Set, 기간 양 끝 포함, 분모 0이면 rates 없음)으로 손으로 계산한 값이다.
- **오늘 날짜는 인자로 받는다.** lib 함수는 `today`(YYYY-MM-DD)를 입력으로 받고, 현재 시각은 실행 스크립트에서만 구한다. verify가 날짜를 고정해 경계를 확인할 수 있다.
- **시트 읽기는 `batchGet` 한 번.** Students·Attendance를 한 요청으로 읽는다(`readSheets`와 같은 방식, 분당 읽기 한도 절약). 행을 머리글 이름으로 객체로 바꾸는 방식도 `sheets.ts`와 같다.
- **lib가 만드는 것은 "쓸 파일 목록".** `buildExport({ students, attendance, today, session, grades, split })` → `[{ fileName, sheets: [{ name, rows, count }] }]`. 실행 스크립트는 이 목록을 받아 존재 검사 → ExcelJS로 쓰기만 한다. 0명 처리(전체 0명이면 실패, 한 파일 방식은 머리글만 있는 시트, 따로 방식은 그 파일 제외)도 lib에서 정한다.
- **인자 해석도 lib에 둔다.** `parseArgs(argv)`가 `--session`·`--split`·`--grade`를 검사한다. `1학년`·`2학년`·`새친구`·`1,2`·`1학년,2학년`을 받고, 중복은 합치며, 학년 순서는 1→2→3→새친구로 맞춘다. `--split`+`--session`, 모르는 인자, 잘못된 값은 오류다.
- **저장 위치는 `os.homedir()/Desktop`으로 고정.** 폴더가 없으면 멈춘다(OneDrive 바탕화면 등으로 옮겨진 PC는 그때 사용자에게 묻는다). 저장 경로가 저장소 안이면 거절한다 — `update-student-notes.mjs`의 `relative()` 검사와 같은 식이다.
- **쓰기 순서.** 모든 대상 파일의 존재를 먼저 확인하고 하나라도 있으면 아무것도 쓰지 않는다. 그 뒤 파일마다 임시 이름(`.xlsx.tmp`)으로 쓰고 이름을 바꾼다. 중간에 실패하면 이번 실행에서 만든 파일을 지운다.
- **엑셀 서식.** 생년월일·연락처·반기 등 글자 열은 셀 형식 `@`(텍스트), 출석률은 `value/100` 숫자에 `0%` 서식, 비고는 `wrapText`. 첫 행과 번호·이름 열 고정(`views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }]`), 자동 필터, 열 너비는 글자 수 기준(상한 40). 시트 이름은 `오전`/`오후`.
- **출력은 건수와 파일 이름만.** 예: `오전 52명 · 오후 48명 → 교적부_2026-12-11.xlsx`. 실패 메시지에도 학생 값을 넣지 않는다.
- **`exceljs`는 devDependency.** `src/`에서 import하지 않으므로 운영 번들과 무관하다. 작업 4의 `npm run build`로 확인한다.
- **스킬:** `karpathy-guidelines`, `ponytail`(lite). 화면 작업이 없어 `react-best-practices`·`frontend-design`은 부르지 않는다.

## 작업 목록

### 1단계: 기반
- [x] 작업 1: `exceljs` 설치와 `.ts` import 확인
- [x] 작업 2: `export-registry-lib.mjs` + `verify-export-registry.mjs`

### 체크포인트: 기반
- [x] `node scripts/verify-export-registry.mjs` 통과 (23/23)
- [ ] 사용자 확인 후 다음으로 진행

### 2단계: 핵심 기능
- [x] 작업 3: `export-registry.mjs` (시트 읽기·파일 쓰기)
- [x] 작업 4: `SKILL.md`

### 체크포인트: 핵심 기능
- [x] 실시트 없이 확인 가능한 실패 경로 확인(잘못된 인자 3종 → 시트 접속 전 종료 코드 1, 저장소 안 경로 거절은 verify)
- [ ] 실제 실행은 **사용자가 요청할 때** 한 번 한다 — 결과 파일은 사람이 엑셀로 열어 확인
- [ ] 사용자 확인 후 다음으로 진행

### 3단계: 마무리
- [x] 작업 5: 문서 갱신

### 체크포인트: 완료
- [x] spec 성공 기준 모두 충족 — 사람 확인 2개는 2026-12-11 첫 실행(`--session 오후 --grade 1,2`, 114명)에서 사용자가 엑셀로 열어 확인, 문제 없음
- [x] `node scripts/verify-export-registry.mjs`(26/26) → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` 통과, E2E 95개 통과, `.next/static`에 exceljs 없음
- [x] REVIEW 준비됨

### 4단계: 후속 변경 — 엑셀 정렬·반기 "주" 표기 (2026-12-11 사용자 요청)

첫 실행 확인 뒤 사용자 요청. 리뷰 범위는 `3be9c6a` 이후. 엑셀만 바뀌고 교적부 화면은 그대로다.

- [x] 작업 6: 비고를 뺀 열 가운데 정렬, 상·하반기 `14주/26주` 표기

### 체크포인트: 4단계
- [x] `node scripts/verify-export-registry.mjs` 통과 (정렬·표기 검사 추가, 27/27)
- [x] `npx tsc --noEmit` 통과
- [x] (사람 확인) 2026-12-11 같은 범위로 다시 실행, 사용자가 엑셀에서 정렬·표기 확인

## 작업 상세

#### 작업 1: `exceljs` 설치와 `.ts` import 확인

**설명:**
- `npm install -D exceljs`.
- 저장소 안에서 `.mjs`가 `../src/lib/attendance-grade.ts`·`date.ts`·`phone.ts`를 import해 함수를 부를 수 있는지 일회성 명령으로 확인한다(파일로 남기지 않는다). 경고(ExperimentalWarning 등)가 나오면 기록하고, 출력에 섞이지 않게 처리할지 정한다.

**완료 기준:**
- [x] `package.json`의 `devDependencies`에 `exceljs` (4.4.0)
- [x] 세 `.ts` 파일 import 성공 (실패하면 멈추고 사용자에게 묻는다)

**검증:**
- [x] `npx tsc --noEmit`

**결과 (2026-12-11):**
- `package.json`에 `type`이 없어 `.ts`를 불러올 때 `MODULE_TYPELESS_PACKAGE_JSON` 경고가 한 줄 나온다. `type: module`을 넣으면 앱 설정 파일까지 영향을 받으므로 넣지 않는다. 기존 `verify-notes-lib.mjs`도 같은 경고를 그대로 두므로 따로 거르지 않는다(작업 2에서 결정 변경).
- `npm audit`에 exceljs 쪽 경고가 늘었다(high: `exceljs`·`unzipper` Zip Slip, moderate: `archiver`·`uuid` 등). 모두 **xlsx를 읽거나 압축을 풀 때**의 문제이거나 쓰지 않는 기능(uuid v3/v5/v6 buf)이다. 이 스킬은 쓰기만 하고 devDependency라 운영 번들·`npm audit --omit=dev`에는 영향이 없다. 대안 `write-excel-file`도 moderate 4건이 있고 자동 필터가 없어 exceljs를 유지한다.

**의존:** 없음
**예상 파일:** `package.json`, `package-lock.json`
**규모:** XS

#### 작업 2: `export-registry-lib.mjs` + `verify-export-registry.mjs`

**설명:**
- lib (순수 함수, 시트 접속 없음, 상단 한국어 주석 + "실제 학생 정보를 적지 않는다")
  - `parseArgs(argv)` → `{ session, split, grades }` 또는 오류
  - `countByMember`·`countServiceDays`, `computeStats(attendance, today)` → `{ rates, firstHalf, secondHalf }`
  - `toExportRow(student, stats, index)` — spec의 컬럼 표대로 값 변환(반 `3반`, 연락처 하이픈·`, ` 연결, 반기 `n/N`, 출석률 정수, 등급·새친구, 빈 값은 빈 문자열)
  - `sortStudents` — 학년(1→2→3→새친구) → 반(숫자) → 이름(`localeCompare('ko')`)
  - `fileNameFor({ session, grades, today })` — `1·2학년`, `2학년·새친구` 표기
  - `buildExport(...)` — 위 "쓸 파일 목록"
  - `COLUMNS` — 머리글 순서 상수(번호 … 비고)
- verify (더미 이름 `홍길동`·`김철수` 등, `010-0000-0000` 형식만)
  - spec 성공 기준 첫 항목의 목록 전부
  - 집계: 같은 날 중복 행 1회, `Status`가 `출석`이 아닌 행 제외, 1년 경계 당일 포함, 기록 0건이면 출석률 0·전원 장결
  - 기준일: 고정 `today`에서 상·하반기 분모가 `countSundays`와 같음
  - `COLUMNS`가 `RegistryTable.tsx`의 `header:` 순서와 같은지 — 파일 텍스트에서 머리글을 뽑아 비교(번호 포함)
  - 통과·실패 개수 출력, 실패 시 종료 코드 1

**완료 기준:**
- [x] lib는 `node:fs`·`googleapis`·`exceljs`를 import하지 않는다 (`node:path`만)
- [x] 코드·주석에 실제 값 없음

**검증:**
- [x] `node scripts/verify-export-registry.mjs` 통과 (23/23)

**결과 (2026-12-11):**
- 저장소 밖 검사(`isOutsideRepo`)와 같은 이름 파일 검사(`planPaths`)도 lib에 순수 함수로 두었다 — spec 성공 기준의 두 항목을 verify로 확인하려고. 실행 스크립트는 `fs.existsSync`만 넘긴다.
- 반기 분모 기대값은 `countSundays`가 아니라 하루씩 세는 방식으로 따로 구해 비교한다.

**의존:** 작업 1
**예상 파일:** `scripts/export-registry-lib.mjs`(신규), `scripts/verify-export-registry.mjs`(신규)
**규모:** M

#### 작업 3: `export-registry.mjs`

**설명:**
- 머리말: 실시트를 **읽기만** 한다는 경고, 사용 절차는 SKILL.md, 사용 예, 사용자 요청 없이 실행하지 않는다.
- 순서: 인자 해석 → 바탕화면 존재·저장소 밖 확인 → `.env.local` 읽기 → `batchGet`(Students·Attendance) → `buildExport` → 대상 파일 존재 검사 → 임시 이름으로 쓰고 이름 바꾸기 → 건수 출력.
- `rates/route.local.ts`의 두 집계 함수 옆에 lib를 가리키는 주석 한 줄을 단다(동작 변경 없음).

**완료 기준:**
- [x] 인자 오류·저장소 안 경로는 시트에 접속하기 전에 멈춘다
- [x] 같은 이름 파일이 하나라도 있으면 아무 파일도 쓰지 않는다
- [x] 출력·오류 메시지에 학생 값이 없다

**검증:**
- [x] 잘못된 인자(`--grade 4`, `--split --session 오전`, `--all`)로 실행 → 시트 접속 전 오류, 종료 코드 1 (실시트 미접속)

**결과 (2026-12-11):**
- 시트 만들기(`addSheet`)를 lib로 옮겼다. 넘겨받은 workbook만 다루고 exceljs를 import하지 않는다. verify가 메모리에서 xlsx를 쓰고 다시 읽어 서식(고정·필터·% 서식·텍스트 형식·비고 줄바꿈·빈 시트)을 확인한다 — 실시트 실행 전에 서식 문제를 잡으려고. verify 26/26.
- 서비스 계정 범위는 읽기 전용(`spreadsheets.readonly`)으로 요청한다.
- [ ] 실제 실행은 체크포인트에서 사용자 요청 시

**의존:** 작업 2
**예상 파일:** `scripts/export-registry.mjs`(신규), `src/app/api/stats/rates/route.local.ts`(주석만)
**규모:** S

#### 작업 4: `SKILL.md`

**설명:**
- `.claude/skills/registry-export/SKILL.md`. frontmatter `description`에 트리거 문구("교적부 엑셀", "교적부 파일로", "명단 엑셀로").
- 내용: spec의 SKILL.md 절차 4단계, 요청 문장 → 인자 대응표(오후만 / 2학년만 / 오전·오후 따로 / 1·2학년), 애매하면 묻는 경우, 출력 그대로 전하기, 만든 파일을 열거나 읽지 않기, 같은 이름 파일이 있을 때 안내.
- 머리 주석: public 저장소라 실제 값을 적지 않는다.

**완료 기준:**
- [x] spec 시나리오 1~9의 요청이 표에서 어떤 인자로 가는지 모두 보인다 (8·9는 2·3절)

**검증:**
- [x] 문서 검토

**의존:** 작업 3
**예상 파일:** `.claude/skills/registry-export/SKILL.md`(신규)
**규모:** XS

#### 작업 5: 문서 갱신

**설명:**
- `AGENTS.md` "실시트 안전": 순수 스크립트 목록에 `export-registry-lib.mjs`·`verify-export-registry.mjs` 추가
- `CLAUDE.md` "Claude 작업 방식": `registry-export` 스킬 한 줄 (요청할 때만, 읽기 전용)
- `docs/architecture.md`: 폴더 구조에 새 스크립트·스킬
- `docs/migration-progress.md`: 완료 항목
- `docs/context-notes.md` 맨 위: `.ts` 직접 import를 고른 이유, dev 서버 API 호출을 버린 이유, 집계 두 함수를 옮겨 적은 이유

**완료 기준:**
- [x] 문서에 실제 값 없음

**검증:**
- [x] 문서 검토

**의존:** 작업 4
**예상 파일:** `AGENTS.md`, `CLAUDE.md`, `docs/architecture.md`, `docs/migration-progress.md`, `docs/context-notes.md`
**규모:** S

#### 작업 6: 엑셀 정렬과 반기 "주" 표기

**설명:**
- `toExportRow`의 반기 값: `${count}/${total}` → `${count}주/${total}주`. 분모가 0이면 지금처럼 빈 칸.
- `addSheet`: 비고를 뺀 모든 열(머리글 포함)을 가로·세로 가운데 정렬. 비고는 지금처럼 왼쪽·위 정렬 + 줄바꿈(여러 줄 비고로 행이 높아져도 다른 열은 세로 가운데).
- 열 너비는 "주"가 붙은 값으로 다시 계산되므로 따로 손대지 않는다.
- verify: 반기 기대값을 `n주/N주`로, xlsx 검사에 정렬(비고 외 `center`·`middle`, 비고 `wrapText`·`top`, 머리글 가운데) 추가.
- spec: 엑셀 내용 표의 상반기·하반기 값과 "화면 표기 그대로" 문구를 고치고, 정렬을 서식에 적는다. context-notes에 엑셀만 화면과 표기가 다른 이유(사용자 요청) 한 줄.

**완료 기준:**
- [x] 교적부 화면(`RegistryTable.tsx`)은 바뀌지 않는다
- [x] 비고 외 열이 가운데, 비고는 왼쪽·위

**검증:**
- [x] `node scripts/verify-export-registry.mjs`(27/27), `npx tsc --noEmit`

**의존:** 없음
**예상 파일:** `scripts/export-registry-lib.mjs`, `scripts/verify-export-registry.mjs`, `docs/plans/2026-12-11-registry-export/spec.md`, `docs/context-notes.md`, `docs/migration-progress.md`
**규모:** XS

## 리뷰 결과 (2026-12-11, 기준 `45b0825`, 범위 `e30e438~1..HEAD`)

| # | 심각도 | 지적 | 처리 |
|---|---|---|---|
| 1 | 중요 | Students 머리글 검사가 5개뿐 — 다른 열 이름이 바뀌면 전원 빈 칸 엑셀이 성공으로 나옴 | 수정: `STUDENT_HEADERS`(엑셀이 읽는 13개) 전부 필수. verify가 Proxy로 실제로 읽는 키가 목록 안에 있는지 확인 |
| 2 | 경미 | 세션·학년을 공백 제거 후 비교 — 화면(값 그대로)과 다른 학생이 나올 수 있음 | 수정: 값 그대로 비교·정렬. verify 추가 |
| 3 | 경미 | 존재 검사 뒤 `renameSync`가 그 사이 생긴 같은 이름 파일을 덮음 | 수정: `copyFileSync(…, COPYFILE_EXCL)`, `EEXIST`면 이번 실행분만 지우고 `중단:`. 스크래치에서 EEXIST·기존 내용 보존 확인 |
| 4 | 경미 | 바탕화면 `홈/Desktop` 고정 — OneDrive 이동 PC에서 틀릴 수 있음 | 수용(사용자): 이 PC는 그 위치가 실제 바탕화면, 2회 실행 확인 |
| 5 | 경미 | `.env.local` 없으면 스택 출력 | 수정: `중단: .env.local을 읽지 못했습니다` (코드 확인 — 실제 파일을 옮겨 시험하지 않음) |
| 6 | 경미 | 집계 함수를 라우트에서 손으로 옮겨 적음 — 조용히 어긋날 수 있음 | 수정: `src/lib/attendance-count.ts`로 빼서 라우트·스크립트 공용. verify가 두 파일 import 확인 |
| 7 | 경미 | 비고 외 칸 줄바꿈이 엑셀에서 잘림 | 수정: 공백 하나로(화면과 같게). verify 추가 |

- 보안 점검: `security-review`는 커밋 안 된 변경만 보는데 작업 트리가 깨끗해 범위 diff로 직접 수행 — 비밀값·출력·경로 조작·수식 주입(exceljs가 글자로 저장)·exceljs 취약점 경로 모두 이상 없음. `security-checklist.md` 4항목 통과
- 다시 검증: verify-export-registry 31/31, tsc, E2E 95개, verify-notes-lib, build, verify-local-only-routes 통과, 운영 번들 exceljs 0건. `/api/stats/rates`는 E2E가 가짜 응답이라 코드 대조로 동작이 같음을 확인(구간·반올림·분모 0 처리)

## 위험과 대응

| 위험 | 영향 | 대응 |
|---|---|---|
| `.ts` import가 저장소 설정(`package.json` type 등) 때문에 실패 | 중 | 작업 1에서 먼저 확인, 실패 시 사용자와 대안 결정 |
| 화면 집계 로직이 나중에 바뀌어 엑셀 숫자와 어긋남 | 중 | REVIEW에서 `src/lib/attendance-count.ts` 공용화로 해소. 컬럼 순서는 verify가 `RegistryTable.tsx`와 비교 |
| 실행 중 오류로 반쯤 쓴 파일이 남음 | 하 | 임시 이름으로 쓰고 이름 바꾸기, 실패 시 이번 실행분 삭제 |
| 결과 파일이 저장소 안에 생겨 커밋됨 | 상 | 바탕화면 고정 + 저장소 안 경로 거절 |
| 실행이 운영 시트 읽기 한도를 씀 | 하 | `batchGet` 한 번, 요청할 때만 실행 |

## 열린 질문

- 없음
