# 검증 기록: 학생 개인정보 보호 강화

- 기준 커밋: `79f4883` (작업 트리 변경 없음 — 검증 시작 시 `git status --short` 비어 있음)
- 범위: `bd0c929..79f4883` (커밋 5개, 57파일)
- 실시트 접속 없음 — 모든 서버 확인은 구글 환경변수를 무효값으로 덮은 E2E 서버(포트 3200)에서만 했다

## 실행한 명령

| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npm run test:e2e` | 107개 통과 (exit 0) |
| `node scripts/verify-notes-lib.mjs` | 통과 (토큰·기간 경계·일요일 수·체크 가능 날짜·분석 주소) |
| `node scripts/verify-name-search.mjs` | 모든 검사 통과 |
| `node scripts/verify-export-registry.mjs` | 31 / 31 |
| `npm run build` | exit 0 |
| `node scripts/verify-local-only-routes.mjs` | 운영 빌드 라우트 25개에 `/registry`·`/teachers`·`/api/stats/rates`·`/api/registry` 없음, 번들에 링크 없음 |

## regression-check (기준: 이번 기능 범위 `bd0c929..HEAD`)

`main`은 여러 기능 전 시점이라(290파일 차이) 이번 기능 범위로 좁혔다.

| 영역 | 해당 | 결과 | 확인 수단 |
|---|---|---|---|
| A 출석 토글 | 해당 (`api/attendance` 인증·로그, `apiFetch`) | 통과 | E2E attendance·name-search spec(롤백·polling·연속 체크) + 코드 확인(POST는 session·admin, 인증이 본문 읽기보다 먼저) |
| B 인증 게이트 | 해당 | 통과 | E2E gates spec(다른 화면을 거친 진입·401 복귀·30분 자동 로그아웃) + api-auth spec(새 탭 재로그인·role 분리) + 코드 확인(`requireRole`은 요청한 role의 쿠키만 본다 — 관리자 쿠키로 교적부 API가 열리지 않음) |
| C 학생·교사 수정/삭제 | 해당 (인증·로그 줄만 추가) | 통과 | E2E homeroom spec "교사 저장 검증" 4개(관리자 로그인 후 실제 라우트 400 확인) + 코드 확인(행 매핑·삭제 순서 변경 없음). 서버 쓰기 자체는 E2E로 검사되지 않는다 |
| D 집계 숫자 | 해당 (인증·로그 줄만, `RegistryTable` 타입만) | 통과 | verify-export-registry 31/31(같은 `attendance-count.ts`), E2E attendance-grade spec + 코드 확인(계산식 변경 없음) |
| E 말씀노트 토큰 API | 해당 (로그 줄만) | 통과 | verify-notes-lib + E2E notes spec + 코드 확인(인증 없음 유지, 응답 필드 변경 없음) |
| F 보안 기본선 | 항상 | 통과 | 변경 파일에 `.env*`·`legacy-gas.json` 없음. 추가된 줄에 실제 전화번호 형식·시트 ID·토큰 주소 0건(더미 `010-0000-0000`·`홍길동`만). `.next/static`에 `AUTH_SECRET`·비밀번호 환경변수 이름 0건. E2E 비밀번호·서명값은 `tests/e2e/auth.ts`의 더미 |

## spec 시나리오

| # | 시나리오 | 결과 | 근거 |
|---|---|---|---|
| 1 | 태블릿에서 교사용 로그인 → 출석체크 동작, 화면이 잠기지 않음 | 통과 | api-auth "새 탭" 테스트가 실제 `/api/auth`로 화면 로그인 후 명단 표시. gates "교사용 출석 화면은 30분 넘게 입력이 없어도 로그아웃되지 않는다" |
| 2 | 탭을 닫고 새 탭에서 게이트 화면 → 비밀번호 다시 요구 | 통과 | api-auth "로그인한 탭을 두고 새 탭을 열면 다시 비밀번호를 묻고…" |
| 3 | 로그인된 기기의 새 탭 주소창에 `/api/roster` → 401 | 통과 | 같은 테스트 — `fresh.goto("/api/roster?session=오전")` 401 |
| 4 | 로그인 없이 데이터 API·수정·삭제 → 401, 시트 미접속 | 통과 | api-auth "로그인 없이 부르면 모든 데이터 API가 401" (19개, GET·POST·PUT·DELETE). 인증은 각 핸들러 첫 줄이라 시트 읽기 전 |
| 5 | 교사용 로그인으로 관리자 API → 401 | 통과 | api-auth "교사용 쿠키로는 관리자·교역자 API가 401" |
| 6 | roster·생일자 응답에 연락처·주소·생년 없음 | 통과(코드 확인) | `src/lib/member-rows.ts`의 `toRosterStudent`·`toRosterTeacher`·`toBirthday*`가 만드는 필드만 응답에 들어간다. 무효 구글 설정이라 실제 응답 본문은 볼 수 없다 — 배포 후 사람 확인에 넣음 |
| 7 | 교적부는 전체 필드, 메인을 거쳐도 섞이지 않음 | 통과 | attendance-grade·homeroom spec이 `/api/registry` 가짜 응답으로 교적부 표 확인. gates "메인에서 명단을 받은 뒤 /registry로 가도 게이트 뒤에 명단이 없다". 캐시 키 `["registry", session]` 분리(코드 확인) |
| 8 | 관리자 30분 미사용 → 게이트, 서버도 거부. 계속 쓰면 유지 | 통과(서버 거부는 코드 확인) | gates "30분 동안 입력이 없으면…"·"입력이 이어지면…". 서버 쪽은 쿠키 `e`(만료 시각) 비교 + 요청마다 갱신(api-auth "관리자 요청은 쿠키 만료를 다시 채운다"로 `Set-Cookie` 확인). 실제 30분 경과 후 서버 거부는 자동 검사 없음 |
| 9 | 연속 실패 → 1초 지연, 10회 초과 429, 맞는 비밀번호는 지연 없음 | 통과 | api-auth "틀린 비밀번호는 1초 늦게 답하고, 10번 틀리면 같은 IP는 막힌다" |
| 10 | iframe 금지·보안 헤더·noindex | 통과 | api-auth "보안 헤더" |

## 실제 동작 확인 (화면)

E2E로 대체. 이번 변경은 화면 모양을 바꾸지 않아(레이아웃·스타일 변경 없음) 폭별 스크린샷 확인은 하지 않았다.

## 남은 리스크 · 사람이 할 확인

- **배포 전(필수):** Vercel에 `AUTH_SECRET` 등록(로컬과 다른 값). 빠뜨리면 로그인과 모든 데이터 API가 500. 예배 시간을 피해 배포
- **배포 후:** 태블릿에서 다시 로그인해 출석 체크 → 탭을 닫고 새로 열면 비밀번호를 묻는지, 개발자 도구 없이도 되는 범위에서 출석·현황·생일자 화면이 평소처럼 나오는지 (시나리오 6의 실제 응답은 이때 자연히 확인됨)
- `AUTH_SECRET`이 없을 때 500을 주는 경로는 E2E 서버에 값이 있어 자동 검사가 없다(코드 확인)
- 메모리 기반 시도 제한은 Vercel 인스턴스끼리 횟수를 나눠 갖지 못한다(spec에서 수용)
- E2E 로그에 hydration 경고가 한 번 찍힌다 — 이번에 추가한 생일자·게이트·API 인증 spec 단독 실행에서는 0건이라 기존 시계 고정 테스트 쪽으로 보인다. 결과에는 영향 없음
