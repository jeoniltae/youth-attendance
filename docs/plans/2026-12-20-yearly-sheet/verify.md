# 검증 기록: 연도별 시트 운영 1단계

- 검증일: 2026-12-21
- 대상: `d7ebf74` (`feature/yearly-sheet`), 비교 기준은 `origin/dev`와의 분기점 `279dfe7` (로컬 `main`은 오래되어 쓰지 않음)
- 운영 시트에는 접속하지 않았다. 서버는 모두 구글 환경변수를 무효값으로 덮고 `GOOGLE_SPREADSHEET_IDS`를 비웠으며, 데이터는 더미 가짜 응답과 메모리 시트다

## 명령 결과

| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit` | 통과 |
| `npm run test:e2e` | 181개 통과 |
| `npm run build` | 통과 (`/members`는 정적 페이지(○) 그대로) |
| `node scripts/verify-local-only-routes.mjs` | 통과 |
| `node scripts/verify-sheet-year.mjs` | 통과 (KST 경계·매핑 없음/깨짐/올해 없음·`readSheetId`·`hasSheetForYear`·ID 생성·`--year` 인자) |
| `node scripts/verify-yearly-routes.mjs` | 통과 (실제 라우트 + 시트 ID별 메모리 시트: 날짜 API 연도·403 가드·미리보기 API) |
| `node scripts/verify-prepare-next-year.mjs` | 통과 (진급·초기화·`fillIds`·`checkSheet`·`--import-classes` 분류) |
| `verify-absence`·`verify-service-dates`·`verify-notes-lib`·`verify-name-search`·`verify-export-registry`(31/31) | 통과 |

- E2E 실행 중 "Hydration failed" 로그가 한 번 찍힌다. `notes.spec.ts:65`가 브라우저 시계를 2026-09-15로 고정해 서버 날짜와 어긋나서 나는 것으로, 이 브랜치 전부터 있었다(`docs/plans/2026-10-31-sermon-notes/verify.md:90`). 테스트는 통과한다
- 앞선 실행에서 `guide.spec.ts`(스켈레톤) 1건이 한 번 실패했고 다시 돌려 3/3 통과했다. 코드 변경과 무관한 타이밍 문제로 본다

## 화면 확인 — `/members?year=2027`

구글 환경변수를 무효값으로 덮은 개발 서버(포트 3300)에 `page.route` 가짜 명단(더미)을 주고, 시계를 2026-12-27로 고정해 측정했다.

| 폭 | 가로 넘침 | 배지(너비×높이) | "올해 명단으로" 링크 | 1년 통계 버튼 |
|---|---|---|---|---|
| 360 | 없음 | 182×28, 화면 안 | 78×20 | 없음 |
| 390 | 없음 | 182×28, 화면 안 | 78×20 | 없음 |
| 768 | 없음 | 204×31, 화면 안 | 89×23 | 없음 |
| 1024 | 없음 | 204×31, 화면 안 | 89×23 | 없음 |
| 1280 | 없음 | 204×31, 화면 안 | 89×23 | 없음 |

- 모든 폭에서 `main` 안 버튼은 15개(세션·필터 칩뿐, 등록·수정·통계 버튼 없음), 카드는 눌러도 팝업이 열리지 않는다
- "올해 명단으로"는 글자 링크라 높이가 20~23px로 44px보다 작다. REVIEW에서 다룰 사소한 항목
- 스크린샷은 저장소 밖 세션 임시 폴더의 `verify-shots/`에 있다

## 영향도 검사

| 영역 | 결과 | 확인 수단 |
|---|---|---|
| A 출석 토글 | 통과 | E2E(저장 실패 500·403 모두 롤백, 403에도 로그인 유지)·`verify-yearly-routes`(지난해 날짜 403, 시트 호출 없음) |
| B 인증 게이트 | 통과 | `members-preview.spec.ts`(주소창 직접 진입·다른 화면 거쳐 진입)·`gates.spec.ts` |
| C 학생·교사 수정 | 통과. 교사 PUT/DELETE는 코드 확인 | `verify-absence`(학생 라우트 실제 실행)·코드 확인(쓰기 함수 전부 `writeSpreadsheetId()`). 아래 "발견한 문제" 1 |
| D 집계 숫자 | 통과 | `verify-absence`·`verify-service-dates`(기존 기대값 그대로)·`verify-yearly-routes`(range·summary가 날짜 연도 시트를 읽음) |
| E 말씀노트 | 통과 | `notes.spec.ts`·`verify-notes-lib`·`verify-absence`·`verify-yearly-routes`(지난해 날짜 저장 403) |
| F 보안 기본선 | 통과 | 분기점 이후 전체 변경에 `.env*`·`legacy-gas.json`·35자 이상 ID형 문자열 없음, 전화번호는 `010-0000-0000`뿐, 테스트 더미 이름은 `legacy-gas.json`과 일치 0건 |

## 발견한 문제

1. **자정 경계의 행 번호 어긋남 (확률 매우 낮음, 미수정)** — `src/app/api/students/[id]/route.ts:35·57`, `src/app/api/teachers/[id]/route.ts:41·63·81`, `src/app/api/attendance/route.ts:104`. `findRowNumber`와 `updateRow`·`deleteRow`가 쓰기 시트를 각각 따로 고른다. 12/31 23:59:59에 찾은 2026 시트의 행 번호로 1/1 00:00에 2027 시트의 같은 번호 행을 덮어쓰거나 지울 수 있다. 두 호출 사이 1초 안팎에 자정이 걸려야 하고 관리자가 그 순간 저장해야 한다. 고치려면 시트 ID를 한 번 정해 여러 라우트에 넘겨야 한다. → 사용자 결정(2026-12-21): 코드는 고치지 않고 운영 문서에 "자정 전후 수정 금지"(12/31 23:55 ~ 1/1 00:05) 안내를 넣었다
2. "올해 명단으로" 링크 높이 20~23px (위 화면 확인). 사소함

## 자동 검사가 닿지 않는 것

- `prepare-next-year.mjs` CLI의 중단 장치(대상 시트에 데이터가 있음·같은 시트 ID·1월에 인자 없음)와 "dry-run은 쓰지 않음"은 코드 경로로만 확인했다. 순수 로직은 `verify-prepare-next-year`가 검사한다. 실제 동작은 사람이 빈 2027 시트로 확인한다([human-tasks.md](./human-tasks.md) 2~4단계)
- 현역 스크립트 8개는 `node --check`와 `sheetForScript` 검사(`verify-sheet-year`)까지. 실시트 실행은 하지 않았다

## 사람이 할 확인

순서와 명령은 [human-tasks.md](./human-tasks.md)에 있다. 예배 시간을 피한다.

- [x] (12/25 완료) 반 편성 엑셀을 받은 뒤 빈 2027 시트로 `prepare-next-year` dry-run → `--apply` → `--import-classes` → `--fill-ids` → `--check` — 이월~ID 채우기는 저장소 밖 일회용 스크립트로 처리하고 `--check` 통과(human-tasks.md 2단계 메모)
- [x] (12/25 확인) 로컬 개발 서버(`.env.local` 매핑)에서 `/members?year=2027`
- [x] 배포 ① 뒤 12/27 주일 출석이 평소대로 2026 시트에 기록된다
- [x] (12/27 확인) 배포 ② 뒤 운영 `/members?year=2027`에 반 편성이 보인다
- [x] (1/1 확인) 1/1~1/2 읽기 확인
- [ ] 1/3 예배 전 첫 쓰기 확인, 말씀노트 QR 1개의 2027 명단 확인

## 리뷰 수정 뒤 재검증 (2026-12-21)

REVIEW(`code-review` 4건 + 직접 보안·UI 점검)에서 나온 항목을 사용자가 고른 대로 고쳤다.

| 항목 | 처리 |
|---|---|
| 매핑에 올해·지난해 시트가 하나도 없으면(예: 12월에 내년만 넣음) 앱 전체 500 | `parseSheetMap`이 올해 자리를 `GOOGLE_SPREADSHEET_ID`로 채우고 오류를 표시한다. 내년 미리보기는 매핑대로. `verify-sheet-year` 케이스 추가, 운영 문서 표 2곳 |
| 반 편성 반영에서 새친구의 학년 배정·세션 이동이 "새 행 후보"가 되어 `--add-new`로 같은 사람이 두 줄 | `planClassImport`가 세션·학년이 달라도 같은 이름이 시트에 있으면 `moved`로 보고하고 쓰지 않는다(학생·교사). 반 미배정·연임 안 함 후보에 중복 보고하지 않음. `verify-prepare-next-year` 케이스 추가, 운영 문서·human-tasks 3단계 |
| 해를 넘겨 열어 둔 `/members`에서 저장하면 지난해 학년·반으로 새해 행을 덮음 | 코드는 그대로, 운영 문서 "자정 전후 수정 금지"에 "해가 바뀐 뒤 처음 고칠 때는 새로고침" 안내 |
| 자정 순간의 학생·교사 등록이 ID를 겹치게 만들 수 있음 | 자정 전후 금지 안내에 "등록"을 넣음 |
| "올해 명단으로" 링크 20~23px | `inline-flex min-h-11 items-center px-1`로 44px |

- `security-review` 스킬은 저장소에 `origin/HEAD`가 없어 실행되지 않아 직접 점검했다: 바뀐 데이터 API 6개 모두 첫 줄 `requireRole`(예외는 말씀노트 토큰 API), 새 404·403 응답에는 연도·고정 문구만 있고 시트 ID·개인정보 없음, 스크립트는 시트 제목만 출력, `.env.local.example`은 자리표시자뿐. 발견 없음
- UI: 배지 색 조합(`bg-gold/15 text-gold`)은 생일자 화면에서 이미 쓰는 조합, 새 hex 색·`outline-none` 없음

| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit` | 통과 |
| `npm run test:e2e` | 181개 통과 |
| `npm run build` | 통과 (`/members` 정적 ○) |
| `node scripts/verify-local-only-routes.mjs` | 통과 |
| 순수 검사 8종 + `node --check scripts/prepare-next-year.mjs` | 통과 |
| `/members?year=2027` 360·390·768·1280px | 가로 넘침 없음, 링크 86~97×44px, 배지와 같은 줄 |
