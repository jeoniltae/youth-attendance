# 검증 기록: 장기결석자(장결자) 관리

- 검증일: 2026-12-17
- 대상: `045ca15` + 검증 중 고친 파일 3개(미커밋, 아래 "검증 중 고친 것")
- 운영 시트에는 접속하지 않았다. 서버는 모두 구글 환경변수를 무효값으로 덮었고, 데이터는 더미 가짜 응답이다

## 명령 결과

마지막 수정 뒤에 다시 실행한 결과다.

| 명령 | 결과 |
|---|---|
| `npm run test:e2e` | 154개 통과 (앞선 실패는 아래 "실패 기록") |
| `npx tsc --noEmit` | 통과 |
| `npm run build` | 통과 |
| `node scripts/verify-local-only-routes.mjs` | 통과, 운영 라우트 28개에 개발 전용 화면 없음 |
| `node scripts/verify-absence.mjs` | 통과. 수정 전에는 UTC·미국 서부 시간대에서도 통과 |
| `verify-service-dates`·`verify-name-search`·`verify-notes-lib`·`verify-export-registry`(31/31) | 통과 |
| `node --check scripts/verify-sheets.mjs` | 통과 (문법만 확인, 실행하지 않음) |

## 검증 중 고친 것

- `AbsenteeBoard.tsx`·`ReturnedNotice.tsx`: 이름 버튼 너비가 38~43px라 최소 44px로 늘렸다
- `gates.spec.ts`: "교적부·관리자 30분 자동 로그아웃" 테스트의 제한 시간을 30초에서 90초로 늘렸다. 시계를 31분 돌려 단독으로 약 11초, 전체 실행에서는 34~39초가 걸린다. 확인하는 내용은 그대로다

## 화면 확인 (운영 빌드)

- 이어지는 흐름(390px): 후보 지정 → 생일자·출석현황·`/members`·메인 어디에도 이름이 잠깐도 비치지 않음, 전체 4명 → 3명 → 이름 검색으로 체크, 전체 4명·출석 2명 → 다시 출석한 학생 알림 → 해제 → 메인 명단 복귀. 통과
- 게이트: 주소창 직접 진입, 메인을 거쳐 진입 모두 이름과 숫자가 없고 관리자 API를 부르지 않았다
- 인증 없이 `GET /api/absences`, `PUT /api/students/[id]/absence`는 401, 운영 빌드의 `/registry`·`/teachers`는 404
- 폭 360·390·768·1024·1280px에서 `/absentees`(두 탭·확인 창·학생 팝업), `/members`, `/`, `/history`, `/birthday`, `/guide`: 가로 넘침 0건, 페이지 오류·콘솔 경고·4xx/5xx 0건
- `/absentees` 두 탭과 확인 창에는 44px보다 작은 버튼이 없다. 학생 팝업의 입력 칸(37~40px)과 다른 화면의 버튼(32~41px)은 전부터 있던 크기이고 바꾸지 않았다
- 스크린샷은 저장소 밖 세션 임시 폴더의 `verify/`에 있다(`화면-폭.png`)

## 영향도 검사

| 영역 | 결과 | 확인 수단 |
|---|---|---|
| A 출석 토글 | 통과 | E2E(롤백·폴링·저장 날짜) + 위 흐름. 토글 훅과 출석 API는 변경 없음 |
| B 인증 게이트 | 통과 | `gates.spec.ts`·`api-auth.spec.ts` + 위 게이트 확인 |
| C 학생·교사 수정 | 통과. 운영 시트 쓰기는 미검사 | `verify-absence`(실제 라우트 + 메모리 시트, 학생 저장 15칸·지정일 유지)·E2E |
| D 집계 숫자 | 통과 | `verify-service-dates`(기존 기대값 그대로)·`verify-absence`·E2E(고치기 전 값과 비교, 메인과 출석현황 인원 일치) |
| E 말씀노트 | 통과 | `verify-absence`(지정일 전후·반 전체 장결·시상 기준)·`verify-notes-lib`·`notes.spec.ts`. 담당 반 목록에 장결자의 반이 남는 것은 코드 확인 |
| F 보안 기본선 | 통과 | 기능 커밋 전체와 미커밋 변경에 `.env*`·`legacy-gas.json`·시트 ID·키·토큰 없음. 전화번호는 더미 값만 |

## 실패 기록

1. 첫 전체 실행: `gates.spec.ts`의 30분 자동 로그아웃 테스트가 30초 시간 초과, 153개 통과 → 제한 시간을 늘린 뒤 두 번 모두 통과
2. 이름 버튼을 고친 뒤 첫 실행: 테스트 서버가 첫 화면(`/`)을 컴파일하다 60초 넘게 멈춰 테스트가 하나도 실행되지 않았다. 같은 코드로 다시 돌려 154개 통과. 전부터 가끔 나던 현상이고 **원인은 확정하지 못했다**. 개발 서버가 구글 글꼴을 내려받는 단계가 의심되지만 확인하지 않았다

## 사람이 할 확인

로컬에서 직접 확인하는 순서는 [manual-check.md](./manual-check.md)에 있다.

- [ ] 운영 시트 Students의 P1에 `장결지정일`을 입력한다. 시트에 열이 O까지만 있으면 열을 하나 추가한다
- [ ] 예배 시간을 피해 배포하고, 한 명을 지정·해제해 본다
- [ ] 전체 인원과 출석률이 달라지는 이유를 적용 전에 교사들에게 알린다
- [ ] 새해 시트에 장결자의 학년·지정일이 옮겨졌는지 본다

## 리뷰 수정 뒤 재검증 (2026-12-17)

대상은 `069682d` + 리뷰 수정(미커밋)이다.

| 명령 | 결과 |
|---|---|
| `npm run test:e2e` | 155개 통과 (리뷰에서 1개 추가, 1개 보강) |
| `npx tsc --noEmit`, `npm run build` | 통과 |
| `verify-local-only-routes`·`verify-absence`·`verify-service-dates`·`verify-name-search`·`verify-notes-lib`·`verify-export-registry`(31/31) | 통과 |
| 운영 빌드에서 이어지는 흐름·게이트·폭 360·390·768·1024·1280px | 통과. 가로 넘침·콘솔 오류 0건 |

## 5단계 검증 — 표 정렬과 일괄 선택 (2026-12-18)

- 기준: `25b3da0` (작업 트리 깨끗). 이후 고친 것은 `docs/architecture.md` 한 줄(`updateRowsCells` 이름 추가)뿐
- 평소 개발 서버(포트 3000)는 사용자가 끈 뒤 실행했다

| 명령 | 결과 |
|---|---|
| `verify-absence`·`verify-service-dates`·`verify-name-search`·`verify-notes-lib`·`verify-export-registry`(31/31) | 통과 |
| `npx tsc --noEmit` | 통과 |
| `npm run test:e2e` | 167개 통과 (5단계에서 12개 추가) |
| `npm run build` | 통과 (`ƒ /api/absences`) |
| `node scripts/verify-local-only-routes.mjs` | 통과 — 운영 라우트 28개 |

**운영 빌드 확인** — `next start -p 3210`, 구글 설정 무효값·인증 더미값, `/api/**`는 브라우저 안 가짜 응답(서버로 나가지 않음)

| 확인 | 결과 |
|---|---|
| 후보 3명 전체 선택 → 지정 → 장결자 5명 전체 선택 → 해제 | 저장 요청 2번(지정 3명·해제 4명). 확인 창 "4명을 장결에서 해제할까요?"(반 없는 1명 제외), 결과 "4명을 장결에서 해제했습니다. 반을 골라야 하는 … 학생은 한 명씩 해제해 주세요." |
| 게이트 — 주소창 직접, 메인을 거쳐 이동 | 둘 다 "관리자 인증" 창과 비밀번호 칸만 있고 이름·체크 칸 0개 |
| 360·390·768·1024·1280px (한 명 고른 상태) | 가로 넘침 없음, 보이는 버튼·링크·체크 칸 중 44px 미만 0개 |
| 콘솔 | `/_vercel/insights/script.js` 404 한 종류뿐 — Vercel에서만 있는 파일이라 로컬에서는 정상 |

- 스크린샷(REVIEW UI 리뷰용, 저장소 밖): 세션 스크래치 폴더 `verify5/absentees-{360,390,768,1024,1280}.png`
- E2E 서버 기록의 hydration 오류 1줄은 `/notes/c/[token]`(말씀노트 QR 화면)에서 나왔다. 5단계는 이 화면을 고치지 않았고 이전 기능 verify.md에도 같은 기록이 있다 — 기존 현상

**사람이 할 확인** — `manual-check.md` 3-1절(여러 명 지정·해제 뒤 운영 시트 P열이 그 행에만 쓰이고 지워지는지). 예배 시간을 피해서 한다

### 영향도 검사 (regression-check, 5단계)

- 범위: `aa4c8c2..HEAD`(5단계, 파일 27개). `main...HEAD`는 dev가 main에 합쳐지기 전이라 이전 기능까지 334개가 걸려, 보안 대조(F)만 그 범위로도 돌렸다
- 기본선: `cbfa5c8`은 문서만 바꿔 코드가 `25b3da0`과 같다 — 위 표의 tsc·E2E 167개·verify-notes-lib·build 결과를 그대로 쓴다

| 영역 | 해당 | 결과 | 확인 수단 |
|---|---|---|---|
| A 출석 토글 | 무관 | 통과 | 관련 파일 변경 없음, `attendance.spec`·`christmas.spec` 통과(E2E 167개 안) |
| B 인증 게이트 | 해당(`/absentees` 본문) | 통과 | 운영 빌드에서 주소창 직접·메인 경유 두 경로 모두 "관리자 인증" 창만, 이름·체크 칸 0개. `gates.spec` 통과. 게이트 코드(`app/absentees/page.tsx`)는 그대로 |
| C 학생 수정·데이터 보존 | 해당(`sheets.ts`·`useStudents.ts`) | 통과 | `updateCells`는 `updateRowsCells`에 한 행을 넘기는 형태로 바뀌었고, `verify-absence`의 한 명 지정·해제 칸 주소 검사와 "학생 저장은 A~O 15칸" 검사가 그대로 통과. 새 `PUT /api/absences`는 `장결지정일` 칸만 쓰는 것을 같은 스크립트로 확인 |
| D 집계 숫자 | 무관 | 통과 | 집계 파일(`absence-overview`·`attendance-range`·`stats`) 변경 없음, `verify-service-dates` 통과 |
| E 말씀노트 토큰 API | 무관 | 통과 | 관련 파일 변경 없음, `notes.spec`·`verify-notes-lib` 통과 |
| F 보안 기본선 | 항상 | 통과 | 아래 |

F 보안 기본선
- `.env*`(예시 파일 제외)·`docs/legacy-gas.json`: `main...HEAD` 전체에 없음
- 비밀키·서비스 계정 주소·시트 주소 모양: `main...HEAD` 추가 줄 0건. 5단계 추가 줄에는 전화번호·이메일 모양도 없음(`010-0000-0000` 제외)
- 새로 쓴 사람 이름: `장소망`(기존 테스트 더미)과 `더미00`식 이름뿐. 캡처 4장은 가이드 더미 명단(`guide/mock/data.json`)의 이름만 찍힘(촬영 직후 확인)
- 새 API `PUT /api/absences` 첫 줄 `requireRole(request, ['admin'])`, 화면 호출은 `apiFetch`

발견한 문제: 없음
