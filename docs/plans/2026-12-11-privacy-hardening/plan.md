# 구현 계획: 학생 개인정보 보호 강화

- spec: ./spec.md (`docs/plans/2026-12-11-privacy-hardening/spec.md`)
- 상태: 완료

## 개요

데이터 API에 서버 인증(서명 쿠키 + 탭 열쇠 헤더)을 붙인다. 출석·생일자 API의 응답에서는 연락처·주소를 뺀다. 여기에 로그인 시도 제한, 보안 헤더, 교적부·관리자 30분 자동 로그아웃, 오류 로그 정리를 더한다. 시트 구조는 바꾸지 않는다. 실시트에 접속하지 않고 검증한다(E2E는 구글 환경변수를 무효값으로 둔다).

## 설계 결정

**spec 열린 질문에 대한 결정**
- **생일자 API에서 생년 연도를 뺀다.** `/birthday`는 월·일만 쓴다(`src/lib/birthdays.ts`). 음력 환산도 생년이 아니라 "올해"를 기준으로 한다(`lunarToSolar(year, …)`). 서버는 `birthMonthDay: "MM-DD"`만 내려 주고, lib는 이 형식을 읽는다.
- **`/teachers`는 기존 `useTeachers`(`/api/teachers`, 관리자)로 옮긴다.** 화면 게이트도 관리자라 role이 일치하고, 새 API가 필요 없다.
- **로그인 시도 제한 수치:** 같은 IP가 15분 안에 10번 틀리면 15분 동안 429로 막는다. 틀릴 때마다 응답을 1초 늦춘다. 맞으면 지연 없이 통과하고 실패 횟수를 초기화한다.

**인증 구조**
- **탭 열쇠는 탭마다 하나이고 role끼리 공유한다.** 화면이 `crypto.randomUUID()`로 만들어 sessionStorage `auth_tab`에 둔다. 로그인할 때 이 값을 서버에 보내면 서버가 role 쿠키 안에 함께 넣어 서명한다. 탭을 닫으면 열쇠가 사라져 세 role이 모두 다시 로그인해야 한다.
- **쿠키**
  - 이름: `auth_session` / `auth_registry` / `auth_admin`
  - 값: `base64url(JSON{ r, t, e }).HMAC` (`AUTH_SECRET`, `node:crypto`). r는 role, t는 탭 열쇠, e는 만료 시각
  - 옵션: `httpOnly`, `sameSite: 'strict'`, `path: '/'`, `secure`(운영에서만, 개발은 http라 끔), `maxAge`
  - 서명 비교는 `timingSafeEqual`로 한다. `src/lib/notes-token.ts`와 같은 방식이다.
- **만료:** 교사용은 로그인 시점부터 12시간 고정이다. 교적부·관리자는 30분이고, 인증된 요청이 올 때마다 쿠키를 다시 써서 30분을 갱신한다(`cookies().set`).
- **`requireRole(request, roles)`** (`src/lib/auth.ts`)
  - 각 Route Handler 첫 줄에서 `const denied = await requireRole(request, ['admin']); if (denied) return denied;`로 부른다.
  - 실패하면 시트를 읽기 전에 `401 { error }`를 돌려주고, 헤더 `X-Auth-Required: session,admin`으로 필요한 role을 알린다.
  - `AUTH_SECRET`이 없으면 500을 돌려준다(닫힌 쪽으로 실패).
- **화면 게이트는 sessionStorage 표시만 본다.** `session_token` 등은 지금 키 이름을 그대로 쓰고, 값은 의미 없는 표시(`"1"`)로 둔다. 서버 상태를 묻는 왕복 요청은 만들지 않는다. 대신 아무 API든 401을 받으면 공용 fetch가 `X-Auth-Required`에 적힌 role의 표시를 지우고 `auth:expired` 이벤트를 보낸다. `useAuthGate`가 이 이벤트를 듣고 게이트를 다시 띄운다. 기존 E2E(`sessionStorage.setItem("session_token","e2e")` + `page.route` 가짜 응답)는 그대로 통과한다.
- **공용 fetch `apiFetch`** (`src/api/http.ts`): `X-Auth-Tab` 헤더 붙이기와 401 처리만 한다. `src/api/*`의 fetch를 이 함수로 바꾼다. 말씀노트 토큰 API(`getClassNotes`·`saveClassNote`)는 제외한다.
- **`/api/auth`**
  - `POST`: 로그인. 쿠키를 발급하고, 시도 제한을 적용하고, `timingSafeEqual`로 비교한다.
  - `GET ?role=`: 쿠키 갱신용 확인. 204 또는 401을 돌려준다.
  - `DELETE ?role=`: 로그아웃. 쿠키를 지운다.
- **로그아웃·만료 시** `queryClient.clear()`로 캐시를 비운다. 렌더 차단 규칙(AGENTS.md)은 그대로 유지한다.

**API별 허용 role**

| API | role |
|---|---|
| `roster` GET, `attendance` GET, `attendance/range` GET, `birthdays` GET, `summary` GET(호출처 없음, 유지) | session |
| `attendance` POST | session, admin (`StudentForm`·`TeacherForm`이 출석을 토글함) |
| `students`·`students/[id]`·`teachers`·`teachers/[id]` 전 메서드, `stats` GET(`YearlyStats`, /members), `stats/member` GET, `notes/summary` GET | admin |
| `registry` GET (신규, `route.local.ts`) | registry |
| `stats/rates` GET (`route.local.ts`) | registry, admin |
| `notes/class` | 예외(토큰) |

**필드 최소화**
- 타입을 새로 둔다.
  - `RosterStudent = Pick<Student, 'id'|'session'|'grade'|'class'|'name'>`
  - `RosterTeacher = Pick<Teacher, 'id'|'session'|'team'|'name'|'homeroomClass'|'homeroomRole'>`
  - `group-members.ts`·`homeroom.ts`는 이 좁은 타입을 받도록 바꾼다. 조사 결과 출석·현황 화면은 이 필드만 쓰고, 덜 쓴 곳은 tsc가 잡는다.
- 교적부 전용 `/api/registry`(`route.local.ts`)는 학생 전체 필드와 `RosterTeacher`를 준다. 교적부에서 교사는 담임 표시에만 쓰인다. 캐시 키는 `["registry", session]`이다.
- 행→객체 변환이 roster·birthdays·students 라우트에 중복돼 있다. 새로 고치는 roster·birthdays·registry만 `src/lib/member-rows.ts`로 모은다. students·teachers 라우트는 건드리지 않는다(외과적 변경).

**보안 헤더**
- `next.config.ts`의 `headers()`로 붙인다.
  - 모든 경로: `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `X-Content-Type-Options: nosniff`, `X-Robots-Tag: noindex, nofollow`
  - `/api/:path*`: `Cache-Control: no-store`
- **`robots.txt` Disallow는 넣지 않는다.** 사용 안내 링크의 카톡 미리보기(2026-11-12 guide-share)가 수집기를 막으면 깨질 수 있어서다. noindex 헤더는 미리보기를 막지 않는다. spec의 "robots·메타" 중 메타 역할은 `X-Robots-Tag`가 맡는다.

**자동 로그아웃**
- `useAuthGate`가 role이 registry·admin일 때만 다음 입력을 감시한다: `pointerdown`·`pointermove`·`keydown`·`wheel`.
  - 30분 동안 입력이 없으면 로그아웃한다(쿠키 삭제 요청 + 표시 삭제 + 캐시 비우기).
  - 입력이 있었는데 마지막 서버 갱신이 10분을 넘었으면 `GET /api/auth?role=`로 쿠키를 갱신한다. 폼을 오래 작성하다가 저장할 때 401이 나는 것을 막기 위해서다.
- 교사용 role에는 타이머를 걸지 않는다.

**오류 로그**
- `console.error(tag, error)`로 Gaxios 오류 객체를 통째로 찍으면 요청 본문(appendRow의 학생 값)까지 Vercel 로그에 남을 수 있다.
- `logApiError(tag, error)` (`src/lib/log.ts`)로 바꿔 `name`·`message`·`code`·HTTP 상태만 남긴다.

**스킬:** `karpathy-guidelines`, `ponytail`(lite), `react-best-practices`. 디자인은 `existing`이라 `frontend-design`은 부르지 않는다.

## 작업 목록

### 1단계: 필드 최소화
- [x] 작업 1: roster 응답 축소와 좁은 타입
- [x] 작업 2: 교적부 전용 API, `/teachers` 데이터 출처 변경
- [x] 작업 3: 생일자 응답 축소(연락처·주소·생년 제거)

### 체크포인트: 필드 최소화
- [x] `npm run test:e2e` → `npx tsc --noEmit` 통과 (E2E 96개 — 기존 95 + 생일자 1)
- [x] 사용자 확인 후 다음으로 진행

### 2단계: 서버 인증·시도 제한
- [x] 작업 4: 인증 lib와 `/api/auth`(쿠키 발급·갱신·로그아웃·시도 제한)
- [x] 작업 5: 화면 쪽 — `apiFetch`, `useAuthGate` 전환, 401 시 게이트 복귀
- [x] 작업 6: 교사용 API에 `requireRole` 적용
- [x] 작업 7: 관리자·교적부 API에 `requireRole` 적용
- [x] 작업 8: API 인증 E2E

### 체크포인트: 서버 인증
- [x] `npm run test:e2e`(103개) → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs`(운영 라우트 25개에 `/api/registry` 없음) 통과
- [x] 게이트 화면: 주소창으로 직접 진입하는 경로와 다른 화면을 거쳐 이동하는 경로 모두 E2E 통과(기존 gates spec + 401 복귀 + 새 탭 재로그인)
- [x] 사용자 확인 후 다음으로 진행

### 3단계: 헤더·자동 로그아웃·로그
- [x] 작업 9: 보안 헤더와 noindex
- [x] 작업 10: 교적부·관리자 30분 자동 로그아웃
- [x] 작업 11: 오류 로그에서 개인정보 제거

### 체크포인트: 헤더·자동 로그아웃·로그
- [x] 검증 4종 통과 (E2E 107개, tsc, build, verify-local-only-routes)
- [x] 사용자 확인 후 다음으로 진행

### 4단계: 문서
- [x] 작업 12: 문서 갱신

### 체크포인트: 완료
- [x] spec 성공 기준 모두 충족 (verify.md — 시나리오 6·8의 서버 쪽은 코드 확인)
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: roster 응답 축소와 좁은 타입
**설명:** `/api/roster`가 `RosterStudent`·`RosterTeacher` 필드만 내려준다. 출석체크·출석 현황 코드가 이 타입으로 동작하게 한다. 교적부·교사 현황은 작업 2 전까지 잠시 필드가 빈다. 체크포인트 전에 작업 2까지 끝낸다.
**완료 기준:**
- [x] roster 응답에 `phone`·`parentPhone`·`address`·`birthdate`·`notes`·`school`·`baptism`·`gender`·`attendanceRate`가 없다
- [x] `group-members.ts`·`homeroom.ts`·`src/api/roster.ts`가 좁은 타입을 쓰고 tsc 0
**검증:**
- [x] `npx tsc --noEmit`, `npm run test:e2e`(출석·이름 검색·담임 spec)
- [x] 수동 확인: roster 라우트 코드에서 반환 객체 필드 확인 (`member-rows.ts` 코드 확인)
**의존:** 없음
**예상 파일:** `src/types/index.ts`, `src/lib/member-rows.ts`(신규), `src/app/api/roster/route.ts`, `src/api/roster.ts`, `src/lib/group-members.ts`·`src/lib/homeroom.ts`
**규모:** M

#### 작업 2: 교적부 전용 API, `/teachers` 데이터 출처 변경
**설명:** `src/app/api/registry/route.local.ts`(학생 전체 + `RosterTeacher`)와 `useRegistry` 훅(`["registry", session]`, keepPrevious)을 만들어 `/registry`가 쓰게 한다. `/teachers`는 `useTeachers(session, isAuthenticated)`로 바꾼다. `verify-local-only-routes.mjs`의 `LOCAL_ONLY`에 `/api/registry`를 넣는다.
**완료 기준:**
- [x] `/registry`·`/teachers`가 roster를 쓰지 않는다
- [x] 운영 빌드 라우트 목록에 `/api/registry`가 없다 (2단계 체크포인트에서 확인)
- [x] 메인을 거쳐 들어가도 교적부·교사 현황 게이트 뒤에 명단이 없다(기존 gates spec)
**검증:**
- [x] `npm run test:e2e`(gates·homeroom·attendance-grade spec의 registry 가짜 응답 경로를 `/api/registry`로 갱신), `npx tsc --noEmit`, `npm run build`, `node scripts/verify-local-only-routes.mjs`
**의존:** 작업 1
- 구현 메모: `useRegistry` 훅 파일은 만들지 않고 화면에서 `useQuery`를 직접 썼다. `/teachers`도 `useTeachers`가 `isPlaceholderData`를 돌려주지 않아 `getTeachers` + `useQuery`(같은 캐시 키 `["teachers", session]`)로 썼다.

**예상 파일:** `src/app/api/registry/route.local.ts`(신규), `src/api/registry.ts`·`src/hooks/useRegistry.ts`(신규), `src/app/registry/page.local.tsx`, `src/app/teachers/page.local.tsx`, `scripts/verify-local-only-routes.mjs` (+ E2E 가짜 응답 경로)
**규모:** M

#### 작업 3: 생일자 응답 축소
**설명:** `/api/birthdays`는 학생 `{id, grade, class, name, birthMonthDay}`, 교사 `{id, name, birthMonthDay, lunarBirthdate}`만 준다. `src/lib/birthdays.ts`는 `MM-DD`를 읽는다.
**완료 기준:**
- [x] 생일자 응답에 연락처·주소·생년이 없다
- [x] 월별 그룹·음력 환산 결과가 바뀌지 않는다
- 구현 메모: 사용 안내 촬영용 가짜 응답(`guide/mock/intercept.js`)도 `/api/birthdays`를 실제 모양(`birthMonthDay`)으로 맞췄다. E2E `tests/e2e/birthday.spec.ts` 추가.
**검증:**
- [x] `npx tsc --noEmit`, `npm run test:e2e`
- [x] 수동 확인: `/birthday` 가짜 응답으로 월 전환·음력 표시(E2E가 없으면 이 작업에서 짧은 spec 추가) — `tests/e2e/birthday.spec.ts`로 확인
**의존:** 작업 1(`member-rows.ts`)
**예상 파일:** `src/app/api/birthdays/route.ts`, `src/api/birthdays.ts`, `src/lib/birthdays.ts`, `src/lib/member-rows.ts`, `src/types/index.ts`
**규모:** S

#### 작업 4: 인증 lib와 `/api/auth`
**설명:** 다음을 만든다.
- `src/lib/auth.ts`: 서명·검증, `requireRole`, 쿠키 발급·삭제, role별 만료
- `src/lib/login-throttle.ts`: IP별 Map. IP는 `x-forwarded-for` 첫 값이고 Vercel이 설정한다. 1,000개를 넘으면 만료 항목부터 정리한다.
- `/api/auth`: POST·GET·DELETE

POST는 `tab`(UUID 형식, 64자 이하)을 받아 검사한다.
**완료 기준:**
- [x] 맞는 비밀번호 → 해당 role 쿠키 발급. 틀리면 약 1초 뒤 401, 15분 안에 10번 틀리면 429
- [x] `AUTH_SECRET`이 없으면 로그인·`requireRole` 모두 500 (코드 경로 확인 — E2E 서버는 값이 있어 자동 검사는 없음)
**검증:**
- [x] `npx tsc --noEmit`, 작업 8의 E2E
**의존:** 없음
**예상 파일:** `src/lib/auth.ts`(신규), `src/lib/login-throttle.ts`(신규), `src/app/api/auth/route.ts`, `.env.local.example`
**규모:** M

#### 작업 5: 화면 쪽 인증 전환
**설명:**
- `src/api/http.ts`의 `apiFetch`가 탭 열쇠를 만들거나 읽어 `X-Auth-Tab`을 붙이고, 401이 오면 해당 role 표시를 지우고 `auth:expired` 이벤트를 보낸다.
- `src/api/*`(말씀노트 토큰 API 제외)를 `apiFetch`로 바꾼다.
- `useAuthGate`
  - 로그인 시 `tab` 전송
  - 표시값 `"1"`
  - 이벤트 구독
  - 로그아웃 시 `DELETE /api/auth` + `queryClient.clear()`
**완료 기준:**
- [x] 데이터 요청마다 `X-Auth-Tab`이 붙는다
- [x] API가 401을 주면 그 화면이 게이트로 돌아가고 명단이 사라진다
- [x] 기존 E2E 전부 통과
- 구현 메모: 탭 열쇠는 `crypto.randomUUID` 대신 `crypto.getRandomValues`로 만든다 — 같은 망 IP(http)로 개발 서버를 열면 randomUUID가 없다. 역할 표시 키·`AuthRole` 타입은 `src/api/http.ts`로 옮기고 `useAuthGate`가 다시 내보낸다.
**검증:**
- [x] `npm run test:e2e`(401 가짜 응답 → 게이트 복귀 시나리오 추가), `npx tsc --noEmit`
**의존:** 작업 4
**예상 파일:** `src/api/http.ts`(신규), `src/api/*.ts` 7개(같은 패턴의 한 줄 교체), `src/hooks/useAuthGate.ts`
**규모:** M (파일 수는 많지만 교체 패턴이 같다)

#### 작업 6: 교사용 API에 `requireRole`
**설명:** 위 표의 session 행과 `attendance` POST(session·admin)에 맨 앞 두 줄을 넣는다.
**완료 기준:**
- [x] 쿠키나 헤더가 없으면 401, 시트 미접속
**검증:**
- [x] 작업 8 E2E, `npx tsc --noEmit`
**의존:** 작업 4·5
**예상 파일:** `api/roster`, `api/attendance`, `api/attendance/range`, `api/birthdays`, `api/summary`의 `route.ts`
**규모:** S

#### 작업 7: 관리자·교적부 API에 `requireRole`
**설명:** 표의 admin·registry 행에 적용한다.
**완료 기준:**
- [x] 교사용 쿠키로 관리자 API를 부르면 401
- [x] 수정·삭제 메서드 포함
**검증:**
- [x] 작업 8 E2E, `npx tsc --noEmit`, `npm run build`
**의존:** 작업 4·5
**예상 파일:** `api/students`, `api/students/[id]`, `api/teachers`, `api/teachers/[id]`, `api/stats`, `api/stats/member`, `api/notes/summary`, `api/stats/rates`(local), `api/registry`(local) — 패턴은 같은 두 줄
**규모:** S~M

#### 작업 8: API 인증 E2E
**설명:**
- `playwright.config.ts` webServer env에 다음을 넣는다. 프로세스 환경변수가 `.env.local`보다 우선이라 실제 비밀번호를 쓰지 않는다.
  - `AUTH_SECRET`
  - `SESSION_PASSWORD`·`REGISTRY_PASSWORD`·`ADMIN_PASSWORD`(더미값)
- `tests/e2e/api-auth.spec.ts`(`request` 픽스처, 가짜 응답 없음)로 다음을 확인한다. 테스트마다 다른 `x-forwarded-for` 값을 넣어 시도 제한이 섞이지 않게 한다.
  1. 쿠키가 없으면 전 데이터 API(GET·POST·PUT·DELETE) 401
  2. 교사용 로그인 → 헤더 없음 401, 다른 열쇠 401, 맞는 열쇠는 인증을 지나 500(무효 구글 설정)
  3. 교사용 쿠키로 관리자 API 401
  4. 틀린 비밀번호 응답 900ms 이상, 11번째 429, 맞는 비밀번호는 빠르게 통과
  5. 새 탭(같은 context의 새 page) → 게이트 표시
**완료 기준:**
- [x] 위 5개 시나리오 통과 (+ 관리자 쿠키 갱신 `Set-Cookie` 확인)
- [x] 실시트 접속 없음(무효 구글 환경변수)
- 구현 메모: 로그인 헬퍼 `tests/e2e/auth.ts`(더미 비밀번호). 실제 `/api/teachers`를 부르던 `homeroom.spec.ts` "교사 저장 검증" 4개는 관리자로 로그인한 뒤 부르게 고쳤다. 401 → 게이트 복귀 시나리오는 `gates.spec.ts`에 넣었다. 보안 헤더 검사는 작업 9에서 추가한다.
**검증:**
- [x] `npm run test:e2e`
**의존:** 작업 6·7
**예상 파일:** `playwright.config.ts`, `tests/e2e/api-auth.spec.ts`(신규)
**규모:** S

#### 작업 9: 보안 헤더와 noindex
**설명:** 설계대로 `next.config.ts`에 `headers()`를 추가한다. 기존 `pageExtensions` 분기는 유지한다.
**완료 기준:**
- [x] 페이지 응답에 4개 헤더, `/api/*` 응답에 `Cache-Control: no-store`
**검증:**
- [x] E2E에 헤더 확인 테스트 1개 추가, `npm run build`
**의존:** 없음
**예상 파일:** `next.config.ts`, `tests/e2e/api-auth.spec.ts`
**규모:** XS

#### 작업 10: 교적부·관리자 30분 자동 로그아웃
**설명:** `useAuthGate`에 registry·admin 전용 미사용 타이머와 10분 간격 쿠키 갱신을 넣는다.
**완료 기준:**
- [x] `/members`에서 30분 입력이 없으면 게이트로 돌아가고 명단이 사라진다
- [x] 입력이 있으면 유지된다
- [x] 교사용 화면(`/`)은 30분이 지나도 그대로다
**검증:**
- [x] E2E(`page.clock`으로 31분 진행) 3개 시나리오, `npx tsc --noEmit`
**의존:** 작업 5
**예상 파일:** `src/hooks/useAuthGate.ts`(또는 `src/hooks/useIdleLogout.ts` 신규), `tests/e2e/gates.spec.ts`
**규모:** S

#### 작업 11: 오류 로그에서 개인정보 제거
**설명:** `src/lib/log.ts`의 `logApiError`로 21곳의 `console.error(tag, error)`를 바꾼다. 남기는 값은 name·message·code·status뿐이다.
**완료 기준:**
- [x] `src/app/api`에 `console.error(…, error)` 형태가 없다 (21곳 교체, 남은 2곳은 환경변수 누락 고정 문구)
- [x] 로그 함수가 오류 객체의 `config`·`response.data`를 출력하지 않는다
**검증:**
- [x] `grep`으로 남은 곳 0, `npx tsc --noEmit`, `npm run build`
**의존:** 작업 6·7(같은 파일이라 뒤에 한다)
**예상 파일:** `src/lib/log.ts`(신규), `src/app/api/**/route*.ts`(같은 한 줄 교체)
**규모:** S

#### 작업 12: 문서 갱신
**설명:** 다음 문서를 갱신한다.
- `AGENTS.md`: "데이터 API에는 서버 인증이 없습니다" 문장 → 서버 인증 요약
- `docs/architecture.md`: 인증 구조의 "보호 수준은 화면 레벨" 문단, API·폴더·환경변수 표
- `.claude/feature-workflow.md`: REVIEW 의무 문장을 "새 API에 `requireRole`이 있는지"로 바꾼다
- `docs/security-checklist.md`: Vercel 등록 목록에 `AUTH_SECRET`
- `.env.local.example`
- `docs/migration-progress.md`
- `docs/context-notes.md`: 맨 위에 결정 기록. 쿠키+탭 열쇠, robots 미사용 이유, 탭 간 로그인 덮어쓰기 한계 포함
- spec 비목표의 운영 수칙은 `docs/security-checklist.md`에 "운영 수칙" 절로도 옮긴다

**완료 기준:**
- [x] 위 문서에 "API에 서버 인증 없음"이라는 문장이 남지 않는다 (2026-12-04 과거 기록 1곳은 고치지 않고 해소 안내를 덧붙임, `docs/plans/`는 당시 기록이라 제외)
- [x] `AUTH_SECRET` 등록 안내가 있다 (`security-checklist.md`·`architecture.md`·`.env.local.example`)
- 구현 메모: `scripts/verify-read-api.mjs`(실시트 확인용)는 고치지 않고 머리말에 "서버 인증 이후 401로 동작하지 않음"을 적었다. 운영 수칙은 `security-checklist.md`의 새 절로 옮겼다.
**검증:**
- [x] `grep -rn "서버 인증이 없\|서버사이드 인증 체크가 없" AGENTS.md docs .claude` — `docs/plans/`(당시 기록)를 빼면 2026-12-04 과거 기록 1곳만 남고(결과 0이 아님), 그 줄에 해소 안내를 덧붙였다
**의존:** 작업 1~11
**예상 파일:** 위 문서
**규모:** S

## 위험과 대응

| 위험 | 영향 | 대응 |
|---|---|---|
| 배포 직후 기존 로그인 상태가 모두 401 → 태블릿 재로그인 필요 | 중 | 예배 시간을 피해 배포한다. 401이 나면 게이트로 자연스럽게 돌아가게 만든다(작업 5) |
| Vercel에 `AUTH_SECRET`을 등록하지 않고 배포 → 로그인 전부 500 | 상 | 문서와 SHIP 단계 확인 항목에 넣는다. 서버는 닫힌 쪽으로 실패한다 |
| 같은 role로 다른 탭에서 로그인하면 쿠키가 덮여 이전 탭이 401 → 다시 로그인 | 하 | 태블릿은 한 탭만 쓰므로 수용하고 context-notes에 기록한다. 기기가 다르면 쿠키도 따로라 무관하다 |
| 401 하나로 `attendance` POST의 session·admin 표시가 함께 지워짐 | 하 | 관리자 화면에서 교사용 표시도 지워져 다시 묻는 정도다. 수용한다 |
| 메모리 기반 시도 제한은 인스턴스끼리 공유되지 않음 | 하 | spec에서 수용함. 1초 지연이 기본 방어다 |
| `cookies().set`(갱신)을 Route Handler 응답에 반영하는 방식이 Next 16에서 다를 수 있음 | 중 | 작업 4 전에 `node_modules/next/dist/docs`의 cookies·route handler 문서를 확인하고, E2E에서 `Set-Cookie` 갱신을 확인한다 |
| `secure` 쿠키는 http 개발 서버에서 저장되지 않음 | 중 | `secure`는 운영(`NODE_ENV==='production'`)에서만 켠다 |
| 범위가 넓어(라우트 15개 + 화면 훅) 회귀 가능성 | 중 | 단계마다 체크포인트를 두고, VERIFY에서 `regression-check`를 돌린다 |

## 열린 질문
- 없음(spec 열린 질문 3개는 "설계 결정"에서 정했다. 다른 값을 원하면 승인 전에 알려 주세요)

## 리뷰 결과 (2026-12-11)

- 수단: `code-review`(high, 범위 `bd0c929..HEAD`) 8건. `security-review` 스킬은 `origin/HEAD`가 없어 시작하지 못해 인증 파일 4개를 직접 점검했다. 프로젝트 의무(새 API `requireRole`·화면 `apiFetch`·응답에 불필요한 개인정보 없음·보안 체크리스트 4항목)는 통과.
- 고친 것
  - [중요] 시도 제한을 IP 하나로 세어 교사용 로그인 성공이 관리자 실패 기록을 지웠다 → IP+role별로 센다(`tryAttempt`)
  - [중요] 비교 뒤에 세어 동시에 몰아 보낸 요청이 모두 비교됐다 → 비교 전에 세고, 맞으면 그 기록만 지운다
  - [중요] 관리자 비밀번호 실패가 같은 IP의 교사용 로그인까지 막았다 → role별 분리로 해결. 교사용 비밀번호 자체를 10번 넘게 틀리면 같은 와이파이 새 로그인이 15분 막히는 한계는 남김(한도 10 유지, 사용자 결정)
  - [사소] 쿠키 갱신 10분 간격 때문에 실제 미사용 약 20분에 서버가 먼저 만료 → 입력이 있으면 1분에 한 번 갱신
  - [사소] `/teachers` 30초 폴링 누락 → `refetchInterval: 30_000`
  - [사소] `scripts/verify-write-api.mjs` 401 안내 추가, `auth.ts` 탭 열쇠 주석 수정
- 그대로 둔 것: 401 하나로 같은 API의 다른 role 표시도 지워지는 점(위험 표에서 수용)
- 재검증: tsc 0, E2E 109개 통과(시도 제한 role 분리·동시 요청 테스트 2개 추가), build 0, verify-local-only-routes 통과

## SHIP 판정 (2026-12-11, `b8b1453`)

- GO. 배포 델타는 dev 7커밋(`origin/main`에만 있는 40커밋은 내용 없는 머지 커밋)
- tsc·build 0, E2E 109개, verify-local-only-routes·verify-notes-lib·verify-name-search·verify-export-registry 31/31 통과
- `.next/static` JS 27개에 비밀값 이름·실제 값 7종 0건, diff에 `.env`·`legacy-gas.json` 없음(`.env.local.example`은 빈 값)
- 운영 의존성 취약점 30건(critical 3·high 15·moderate 12)은 package 변경이 없어 모두 기존
- 배포 전 사람 확인: Vercel에 `AUTH_SECRET` 등록(로컬과 다른 값), 예배 시간을 피해 배포, 배포 후 태블릿 재로그인
