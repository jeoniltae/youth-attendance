<!-- BEGIN:nextjs-agent-rules -->
# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` before writing any code. Heed deprecation notices.
<!-- END:nextjs-agent-rules -->

# 고등부 전자출석부 — 핵심 규칙

어떤 도구로 작업하든 항상 지키는 규칙만 모았습니다. 설계 상세는 `docs/architecture.md`에서 필요할 때 봅니다.

## 관련 문서

작업 전에 아래 문서를 반드시 확인하세요.

- 설계 상세 — 인증 구조 전문·시트 구조·타입·화면·API·폴더 구조·환경변수: `docs/architecture.md`
- 코딩 규칙 및 금지 사항: `docs/coding-guidelines.md`
- 작업 결정 기록 (왜 그렇게 했는지): `docs/context-notes.md`
- 마이그레이션 진행 상태 (무엇을 어떤 순서로 했는지): `docs/migration-progress.md`
  - 새 기능을 완료하면 이 문서에 항목을 추가하고, 판단 근거는 `context-notes.md`에 남깁니다.
- 보안 체크리스트 (커밋 전 필수 확인): `docs/security-checklist.md`
- 기존 GAS 원본 코드 (마이그레이션 참고용, git 추적 제외): `docs/legacy-gas.json`
  - 이 프로젝트의 시트 구조, 비즈니스 로직, API 설계는 이미 `docs/architecture.md`에 정리되어 있습니다.
  - 원본 파일은 구체적인 구현 디테일(예: 특정 함수의 정렬 로직, 엣지 케이스 처리)이 불분명할 때만 참고하세요.
  - **이 파일은 실제 학생 개인정보(이름, 연락처, 주소)를 포함하므로 `.gitignore`에 등록되어 있습니다. 코드나 커밋에 실제 값을 그대로 옮기지 마세요.**

## 보안 주의사항

이 저장소는 **public**으로 운영됩니다. 다음 항목은 절대 커밋하지 않습니다.

- 실제 스프레드시트 ID, Service Account 키, 관리자 비밀번호 → `.env.local`에만 작성
- 실제 학생/교사 개인정보(이름, 전화번호, 주소, 생년월일) → 코드, 주석, 테스트 데이터 어디에도 사용하지 않고 더미 데이터(`홍길동`, `010-0000-0000` 등)로 대체
- 커밋 전에는 `docs/security-checklist.md`를 기준으로 확인합니다.

## 실시트 안전 — 운영 스프레드시트를 건드리지 않는다

- `.env.local`로 띄운 서버(`npm run dev` 포함)는 운영 시트에 바로 연결됩니다. 그 서버에 브라우저·`curl`로 접속하지 않습니다 — 출석 토글·삭제가 그대로 기록되고, 읽기도 운영과 같은 서비스 계정의 분당 한도를 나눠 씁니다.
- 화면·API 확인용 서버는 `GOOGLE_SERVICE_ACCOUNT_EMAIL`·`GOOGLE_PRIVATE_KEY`·`GOOGLE_SPREADSHEET_ID`를 무효값으로, `GOOGLE_SPREADSHEET_IDS`를 빈 값으로 덮어 띄우고, 데이터는 `page.route` 가짜 응답으로 줍니다(`npm run test:e2e`가 이 방식).
- `scripts/` 중 `verify-notes-lib.mjs`·`verify-local-only-routes.mjs`·`verify-name-search.mjs`·`student-notes-lib.mjs`·`export-registry-lib.mjs`·`verify-export-registry.mjs`·`verify-service-dates.mjs`·`verify-absence.mjs`·`verify-sheet-year.mjs`·`verify-yearly-routes.mjs`·`verify-prepare-next-year.mjs`·`prepare-next-year-lib.mjs`·`sheet-schema.mjs`(순수 함수·가짜 시트)를 뺀 나머지는 실시트에 접속하거나 시트를 고칩니다. 사용자 요청 없이 실행하지 않고, 실행 전에 파일 머리말을 읽습니다.
- 개발 서버 전용 화면(`/registry`·`/teachers`·`/api/stats/rates`·`/api/registry`)도 `.env.local` 개발 서버가 아니라 위처럼 구글 환경변수를 무효값으로 덮은 개발 서버(`next dev`)로 확인합니다.
- 실시트 확인이 꼭 필요하면 실행하지 말고 사용자에게 "사람이 할 확인"으로 넘깁니다. 절차는 `regression-check` 스킬 0절.

## 인증 게이트

화면 진입은 서로 독립인 비밀번호 게이트 3종이 막습니다. 상세는 `docs/architecture.md` "인증 구조".

- 교사용(`session`, `SESSION_PASSWORD`): `/`·`/history`·`/birthday`·`/guide` — `PublicGate`
- 교역자용(`registry`, `REGISTRY_PASSWORD`): `/registry`
- 관리자용(`admin`, `ADMIN_PASSWORD`): `/members`·`/absentees`·`/teachers`·`/notes/summary`
- 말씀노트 체크(`/notes/c/[token]`)는 게이트 없이 반별 비밀 토큰 링크로 엽니다. 데이터 API(`/api/*`)는 서버가 role별 서명 쿠키와 탭 열쇠 헤더(`X-Auth-Tab`)를 함께 확인합니다(`src/lib/auth.ts`의 `requireRole`) — 새 API는 첫 줄에 `requireRole`을 넣고, 화면 쪽 호출은 `src/api/http.ts`의 `apiFetch`를 씁니다. 예외는 말씀노트 토큰 API(`/api/notes/class`)뿐입니다.
- ⚠️ **교적부(`/registry`)·교사 현황(`/teachers`)은 개발 서버(`npm run dev`) 전용입니다.** 운영 빌드
  (Vercel 운영·프리뷰, 로컬 `next build && next start` 포함)에는 라우트가 없어 404입니다. 파일 이름이
  `page.local.tsx`이고 `next.config.ts`가 개발 서버일 때만 `local.tsx`/`local.ts` 확장자를 라우트로
  인식합니다(`/api/stats/rates`도 같은 방식). 진입 버튼(메인 교적부·`/members` 교사 현황)과 사용 안내의
  `교사 현황 보기`는 `process.env.NODE_ENV === "development"` 조건을 **사용 지점에 직접** 씁니다 — 공용
  상수로 빼면 Turbopack이 모듈 간 상수를 접지 못해 링크 코드가 운영 번들에 남습니다. 게이트는 로컬에서도
  지금처럼 동작하고, 데이터 API(`/api/students` 등)는 운영에 그대로 남습니다.
- ⚠️ **게이트 화면은 데이터 훅의 `enabled`뿐 아니라 렌더도 막아야 합니다.** React Query의
  `enabled: false`는 새 요청만 막고 **캐시 읽기는 막지 못합니다.** `["roster", session]`처럼
  queryKey를 공유하는 화면이 있으면, 다른 화면에서 이미 받아둔 데이터가 그대로 꺼내져
  `isLoading`이 false가 되고 게이트 모달 뒤에 실데이터가 그려집니다. 표가 하나면
  `{!isAuthenticated ? null : …}`로, 표시 지점이 여러 곳이면 `isLoading`에 인증 여부를
  합쳐서 막습니다. **주소창으로 직접 들어가면 캐시가 비어 있어 증상이 안 보이므로, 검증은
  반드시 다른 화면을 거쳐 이동하는 경로로 해야 합니다**(SSR HTML 확인으로는 잡히지 않음).

## 검증 순서

- `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` (린트 스크립트 없음). `test:e2e`는 포트 3200에 자체 서버를 띄우므로 평소 dev 서버를 끄고 실행합니다.
- 게이트 화면을 건드렸으면 주소창 직접 진입과 다른 화면을 거쳐 이동하는 경로를 모두 봅니다.
- 스크린샷은 저장소 밖 임시 폴더에만 둡니다(실데이터가 찍힐 수 있음).

## 프로젝트 개요

교회 고등부 출석 및 교적 관리 시스템을 Google Apps Script(GAS)에서 Next.js로 마이그레이션하는 프로젝트입니다.
기존 GAS 웹앱의 화면 기능과 디자인을 최대한 유지하면서, React 기반의 현대적인 구조로 재구성합니다.

## 기술 스택

- **Framework**: Next.js 16.2.9 (App Router)
- **Language**: TypeScript
- **Styling**: TailwindCSS + shadcn/ui
- **Server State**: @tanstack/react-query (polling 30초 간격 + Optimistic Update)
- **E2E Test**: Playwright (`npm run test:e2e`, 실시트 미접속 — `/api/*`는 `page.route` 가짜 응답)
- **API**: Next.js Route Handlers (`src/app/api/`)
- **Database**: Google Sheets API v4 (Service Account 인증)
- **Deploy**: Vercel
