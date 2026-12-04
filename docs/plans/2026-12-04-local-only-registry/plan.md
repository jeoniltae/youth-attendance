# 구현 계획: 교적부·교사 현황 운영 환경 제거 (로컬 개발 서버 전용)

- spec: ./spec.md
- 상태: 완료 (2026-12-04 SHIP — deploy-gate GO `57067e3`. 이력: 리뷰 완료 — nit 4건 중 3건 수정·1건 수용, 검증 완료 `737ec44`)

## 개요
`/registry`·`/teachers`·`/api/stats/rates`를 운영 빌드에서 라우트째 빼고, 운영 화면의 진입 버튼(메인 교적부·`/members` 교사 현황)과 사용 안내 `교사 현황 보기`를 숨긴다. `npm run dev`에서는 전부 지금과 같다.

## 설계 결정
- **라우트 제거는 `pageExtensions` + `.local.tsx`** — Next 16.2.4 `createValidFileMatcher`(node_modules/next/dist/server/lib/find-page-file.js)의 판정식이 `(^page|/page)\.(확장자 목록)$`이라, 운영 목록이 `tsx`/`ts`뿐이면 `page.local.tsx`는 라우트가 아니다. 개발 서버에서만 `local.tsx`/`local.ts`를 목록에 더한다
- **config는 phase로 판정** — `next.config.ts`를 `(phase) => config` 함수로 바꾸고 `PHASE_DEVELOPMENT_SERVER`(next/constants)일 때만 local 확장자를 넣는다. E2E(`next dev -p 3200`)·캡처 서버(`next dev -p 3100`)도 개발 서버라 그대로 동작한다
- **화면 분기는 사용 지점에 `process.env.NODE_ENV === "development"`를 직접 쓴다** (BUILD 중 변경, 사용자 결정) — 처음 계획은 `src/lib/local-only.ts`의 `LOCAL_ONLY` 상수였으나, Turbopack이 다른 모듈에서 가져온 상수를 접지 않아 값은 `false`인데도 `href:"/registry"` 코드가 운영 번들에 죽은 코드로 남았다. 그 자리에 직접 쓰면 빌드가 접어 분기째 빠진다. `next dev`에서 phase와 NODE_ENV는 항상 함께 개발값이다
- 사용 안내는 NAV `members-teachers` 항목을 개발 서버일 때만 넣는다 → 운영에서는 `KNOWN_IDS`에서도 빠져 `#members-teachers`가 무시된다(page.tsx:167 기존 처리)
- 컴포넌트(`src/components/registry/`)·`getAttendanceRates`·게이트 코드는 건드리지 않는다(spec 비목표)

## 작업 목록

### 1단계: 기반 (위험한 것 먼저)
- [x] 작업 1: 운영 빌드에서 세 라우트 제거

### 체크포인트: 기반
- [x] `npm run build` 라우트 목록에 `/registry`·`/teachers`·`/api/stats/rates` 없음
- [x] `npm run dev`에서 세 주소가 지금처럼 열림
- [x] 사용자 확인 후 다음으로 진행 (사용자가 커밋 후 다음 작업 진행을 요청)

### 2단계: 진입로 숨기기
- [x] 작업 2: 진입 버튼을 개발 서버에서만 표시
- [x] 작업 3: 사용 안내 `교사 현황 보기`를 개발 서버에서만 표시

### 체크포인트: 진입로
- [x] `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` 통과 (E2E 26개)
- [x] 운영 빌드 정적 번들에 `"/registry"`·`"/teachers"` 링크와 `교사 현황 보기` 문구 없음 (`.next/static`·미리 렌더된 `/guide` HTML 검색, 총무팀 카드는 교사 현황 없는 문구로 들어감)
- [x] 사용자 확인 후 다음으로 진행 (사용자가 커밋 후 다음 작업 진행을 요청)

### 3단계: 문서
- [x] 작업 4: 문서 갱신

### 체크포인트: 완료
- [x] spec 성공 기준 5개 충족
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 운영 빌드에서 세 라우트 제거
**설명:** `next.config.ts`를 phase 함수로 바꿔 개발 서버에서만 `local.tsx`·`local.ts`(+기본 `tsx`·`ts`·`jsx`·`js`)를 인식하게 하고, 세 파일 이름을 바꾼다. 내용은 그대로.
- `src/app/registry/page.tsx` → `page.local.tsx`
- `src/app/teachers/page.tsx` → `page.local.tsx`
- `src/app/api/stats/rates/route.ts` → `route.local.ts`

**완료 기준:**
- [x] 운영 빌드 라우트 목록에서 세 경로가 빠졌다
- [x] 개발 서버에서 세 경로가 200으로 열린다(화면은 게이트 모달)
- [x] 다른 라우트(`/`, `/members`, `/guide`, `/api/*`)는 운영 빌드 목록에 그대로 있다

**검증:**
- [x] `npm run build` 출력의 Route 표 확인
- [x] `npm run test:e2e` (`gates.spec.ts`의 `/registry`·`/teachers` 게이트 검사가 dev에서 계속 통과)
- [x] 수동 확인: dev 서버에서 `curl -s -o /dev/null -w "%{http_code}"`로 세 경로 상태 코드 — BUILD에서 curl(실시트 설정, 읽기만), VERIFY에서 무효 구글 설정 dev 서버로 재확인(페이지 200·API 500=라우트 있음)

**의존:** 없음
**예상 파일:** `next.config.ts`, 위 3개 파일(이름 변경)
**규모:** S

#### 작업 2: 진입 버튼을 개발 서버에서만 표시
**설명:** 메인 헤더 `교적부` 링크(page.tsx:170), 모바일 메뉴 `registry` 항목(page.tsx:220-227), `/members` `교사 현황` 링크(members/page.tsx:307)를 `process.env.NODE_ENV === "development"`일 때만 그린다. 모바일 메뉴는 items 배열에서 조건부로 빼는 방식(`...(조건 ? [항목] : [])`).
- 변경(BUILD): 처음엔 `src/lib/local-only.ts` 상수로 만들었으나 운영 번들에 링크 코드가 남아(Turbopack 모듈 간 상수 미접기) 사용 지점 직접 쓰기로 바꾸고 파일을 지웠다. 이유는 page.tsx 교적부 버튼 위 주석

**완료 기준:**
- [x] dev에서 세 진입로가 지금처럼 보이고 이동한다
- [x] 운영 빌드 정적 번들(`.next/static`)에 `"/registry"`·`"/teachers"` 문자열이 없다
- [x] 버튼 줄 레이아웃이 깨지지 않는다(빈 래퍼·구분선이 남지 않음) — 코드 확인: 교적부는 출석현황·생일축하와 같은 묶음 안 마지막 항목, 교사 현황은 flex-wrap 줄의 한 항목이라 빠져도 빈 래퍼가 없다. 화면 확인은 VERIFY

**검증:**
- [x] `npx tsc --noEmit`, `npm run build`
- [x] `grep -rl '"/registry"\|"/teachers"' .next/static` 결과 없음
- [x] 수동 확인: dev에서 `/` 헤더(1280px)·모바일 메뉴(360px), `/members` 버튼 줄 — Playwright 스크립트(가짜 응답)로 확인, 버튼 클릭 시 /registry·/teachers 이동

**의존:** 작업 1
**예상 파일:** `src/app/page.tsx`, `src/app/members/page.tsx`
**규모:** S

#### 작업 3: 사용 안내 `교사 현황 보기`를 개발 서버에서만 표시
**설명:** `src/app/guide/page.tsx`에서 NAV `members` children의 `members-teachers` 항목, `<GuideSubSection id="members-teachers">` 블록, 총무팀용 카드 desc의 `교사 현황 ·`을 `process.env.NODE_ENV === "development"` 조건(사용 지점에 직접)으로 바꾼다. 파일 상단 주석도 맞춘다. 캡처 파일·`shots.json`은 그대로(spec 비목표).

**완료 기준:**
- [x] dev의 `/guide`에서 목차·작은 주제·카드 문구가 지금과 같다
- [x] 운영 빌드 번들에 `교사 현황 보기` 문구가 없다
- [x] `/guide#members-teachers`로 들어와도 오류 없이 열린다(운영은 무시, dev는 펼침)

**검증:**
- [x] `npm run test:e2e` (guide.spec.ts — 공유·앵커 검사가 dev에서 계속 통과)
- [x] `grep -rl '교사 현황 보기' .next/static` 결과 없음
- [x] 수동 확인: dev `/guide` 학생 관리 절 목차

**의존:** 작업 2(같은 조건 쓰는 방식)
**예상 파일:** `src/app/guide/page.tsx`
**규모:** XS

#### 작업 4: 문서 갱신
**설명:** 운영/로컬 구분을 문서에 반영한다.
- `CLAUDE.md` — 인증 구조(registry 게이트·admin 게이트의 `/teachers`가 로컬 전용), 화면 표(`/registry`·`/teachers` 로컬 전용 표기), 폴더 구조(파일 이름 `.local`, `next.config.ts`, 진입 버튼의 개발 서버 조건), API 표(`/api/stats/rates` 로컬 전용), 환경변수(`REGISTRY_PASSWORD`는 로컬에서만 필요), `/guide` 설명
- `docs/context-notes.md` 맨 위 — 왜 pageExtensions인지, 왜 개발 서버 기준인지, 데이터 API는 여전히 열려 있다는 점
- `docs/migration-progress.md` — 완료 항목

**완료 기준:**
- [x] CLAUDE.md에 `/registry`·`/teachers`·`/api/stats/rates`가 운영에 없다는 표기가 화면 표·폴더 구조·API 표에 모두 있다 (+ 인증 구조 ⚠️ 항목·환경변수 주석)
- [x] context-notes에 판단 근거 섹션과 목차 항목이 있다

**검증:**
- [x] 수동 확인: `grep -n "registry\|teachers\|stats/rates" CLAUDE.md`로 빠진 곳 확인

**의존:** 작업 1~3
**예상 파일:** `CLAUDE.md`, `docs/context-notes.md`, `docs/migration-progress.md`
**규모:** S

## 위험과 대응
| 위험 | 영향 | 대응 |
|------|------|------|
| Turbopack 빌드가 `pageExtensions`를 다르게 처리 | 상 | 작업 1을 맨 앞에 두고 build 라우트 목록으로 바로 확인. 실패하면 멈추고 `notFound()` layout 방식으로 바꿀지 묻는다 |
| `.next` 안 dev 타입 파일이 남아 tsc가 사라진 라우트를 참조 | 하 | build 전 `.next` 정리 후 재실행 |
| 로컬 `next build && next start`에서 두 화면이 안 보여 혼란 | 하 | spec 비목표로 명시, CLAUDE.md에 적음 |
| 데이터 API(`/api/students`)는 여전히 개인정보를 반환 | 중 | 범위 밖(spec 비목표). REVIEW에서 이번 변경이 악화시키지 않았는지만 확인 |

## 열린 질문
- 없음 (spec 열린 질문은 Next 소스 확인으로 해소)

## 리뷰 결과 (2026-12-04, 범위 `4c6546f..8b180df`)

`code-review`(medium) nit 4건, `security-review`는 `origin/HEAD`가 없어 스킬 실행 실패 → 직접 점검.

| # | 지적 | 결정 | 조치 |
|---|---|---|---|
| 1 | 운영 사용 안내 캡처에 사라진 버튼이 보인다 — `50-members-menu`의 교적부, `/members` 헤더 캡처(52 등)의 교사 현황. 캡처 서버가 `next dev`라서 | **수용**(사용자 결정) | 재촬영하지 않음. 촬영 시 두 링크를 숨기고 `/`·`/members` 캡처를 다시 찍는 것은 후속 과제 |
| 2 | 이미 공유된 `/guide#members-teachers`가 운영에서 맨 위로만 열린다 | 수정 | `RETIRED_IDS`로 부모 절 `members`를 펼친다(주소는 `#members`로 바뀜). 운영 빌드에서 학생 관리 절 펼침·들어가기 캡처 표시 확인, 개발 서버는 기존대로 교사 현황 보기 펼침 |
| 3 | 운영 빌드에서 라우트가 빠졌는지 자동 검사가 없다(E2E는 dev만) | 수정 | `scripts/verify-local-only-routes.mjs` 추가 — build 직후 라우트 목록에 세 경로 없음 + 번들에 `"/registry"`·`"/teachers"` 링크 없음. `next.config.ts`를 일부러 항상 local 포함으로 바꾸면 실패, 되돌리면 통과 확인 |
| 4 | 사용 안내 상단 주석이 교사 현황을 그대로 나열 | 수정 | 주석을 실제 운영 내용으로 정리 |

- 보안 점검: 새 비밀값·환경변수·외부 요청 없음, 운영 노출 범위는 화면 2개·`/api/stats/rates`만큼 줄었다. 데이터 API는 그대로(악화 없음). 매 커밋 전 체크리스트 4항목 이상 없음
- 수정 후 재검증: tsc 0, E2E 26개 통과, build 0, 새 검사 스크립트 통과, 운영 빌드·개발 서버 시나리오 재확인(가짜 응답, 실시트 미접속). E2E의 hydration 경고 1줄은 `/notes/c/[token]` 기존 경고
- 운영 번들에 `members-teachers` id 문자열 1개는 2번 수정으로 다시 들어간다(화면 문구 아님)
