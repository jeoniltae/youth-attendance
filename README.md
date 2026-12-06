# 서울광염교회 고등부 전자출석부

교회 고등부의 주일 출석 체크와 교적(학생·교사 명단) 관리를 위한 웹앱입니다.
교사가 예배 중 휴대폰으로 학생 카드를 눌러 출석을 기록하고, 출석 현황·생일자·말씀노트 기록을 함께 봅니다.
기존 Google Apps Script 웹앱을 Next.js로 옮긴 것으로, 데이터는 그대로 Google 스프레드시트에 저장됩니다.

> ⚠️ **이 저장소는 public입니다.** 실제 학생·교사의 이름·연락처·주소·생년월일, 스프레드시트 ID, 키, 비밀번호는
> 코드·주석·커밋·스크린샷 어디에도 넣지 않습니다. 예시와 테스트에는 `홍길동`, `010-0000-0000` 같은 더미 값만 씁니다.
> 커밋 전에 [docs/security-checklist.md](docs/security-checklist.md)를 확인하세요.

## 주요 화면

| 경로 | 화면 | 비밀번호 |
|---|---|---|
| `/` | 출석 체크 — 세션(오전/오후)별 학생·교사 카드, 요약 통계 | 교사용 |
| `/history` | 출석 현황 — 학년·반·팀별, 1주 또는 여러 주 기간 조회 | 교사용 |
| `/birthday` | 생일자 — 월별, 교사 음력 생일 환산 | 교사용 |
| `/guide` | 사용 안내 — 휴대폰 캡처와 함께 단계별 설명 | 교사용 |
| `/members` | 학생·교사 관리 — 등록·수정·삭제, 지난 출석 수정 | 관리자용 |
| `/notes/summary` | 말씀노트 시상 명단 | 관리자용 |
| `/notes/c/[token]` | 말씀노트 체크 — 반별 비밀 링크(QR)로 진입 | 없음 |
| `/registry`, `/teachers` | 교적부·교사 현황 — **개발 서버(`npm run dev`)에서만** 열림 | 교역자용 / 관리자용 |

비밀번호는 화면 진입만 막습니다. 데이터 API(`/api/*`)에는 서버 인증이 없으므로 주소를 알면 직접 호출할 수 있습니다.

## 기술 스택

- Next.js 16 (App Router, Turbopack) · React 19 · TypeScript
- Tailwind CSS 4 · Base UI 기반 shadcn 스타일 컴포넌트 · Recharts · TanStack Table
- TanStack Query — 30초 polling + 낙관적 업데이트(누르면 바로 반영, 저장 실패 시 되돌림)
- Google Sheets API v4 (Service Account) — Route Handler(`src/app/api/`)에서만 호출해 키가 브라우저로 나가지 않음
- Playwright E2E · Vercel 배포

## 시작하기

Node.js 20 이상이 필요합니다.

```bash
npm install
cp .env.local.example .env.local   # 값을 채운다 (아래 표)
npm run dev                        # http://localhost:3000
```

> ⚠️ `.env.local`로 띄운 개발 서버는 **운영 스프레드시트에 바로 연결됩니다.** 화면에서 출석을 누르거나 학생을 지우면
> 실제 기록이 바뀝니다. 기능 확인만 할 때는 테스트용 시트 사본의 ID를 쓰거나, 아래 E2E처럼 가짜 응답으로 확인하세요.

### 환경변수

값은 `.env.local`(git 추적 제외)과 Vercel 프로젝트 설정에만 넣습니다.

| 이름 | 용도 |
|---|---|
| `GOOGLE_SERVICE_ACCOUNT_EMAIL` | 서비스 계정 이메일. 스프레드시트에 편집자로 공유해 둔다 |
| `GOOGLE_PRIVATE_KEY` | 서비스 계정 개인키 (`\n` 포함 한 줄) |
| `GOOGLE_SPREADSHEET_ID` | 출석부 스프레드시트 ID |
| `SESSION_PASSWORD` | 교사용 비밀번호 — 출석 체크·현황·생일자·사용 안내 |
| `ADMIN_PASSWORD` | 관리자 비밀번호 — 학생·교사 관리, 말씀노트 시상, 교사 현황 |
| `REGISTRY_PASSWORD` | 교역자용 비밀번호 — 교적부 (개발 서버 전용이라 로컬에만 있으면 됨) |
| `NOTES_QR_SECRET` | 말씀노트 반별 링크 토큰 비밀값. **바꾸면 반별 QR을 전부 다시 인쇄**해야 한다 |

### 스프레드시트 구조

탭은 `Students` · `Teachers` · `Attendance` · `SermonNotes` 4개입니다. 컬럼 정의는 [docs/architecture.md](docs/architecture.md)의 "스프레드시트 DB 구조"를 보세요.
출석은 `Attendance`에 행이 **있으면 출석, 없으면 결석**입니다. `SermonNotes` 탭이 없으면 학생 삭제가 실패하므로 새 시트에는 먼저
`node scripts/add-sermon-notes-sheet.mjs`로 만들어 둡니다. 해마다 새 시트로 운영하는 방법은 [docs/yearly-sheet-operation.md](docs/yearly-sheet-operation.md)에 있습니다.

## 명령

| 명령 | 내용 |
|---|---|
| `npm run dev` | 개발 서버 (교적부·교사 현황 포함) |
| `npm run build` / `npm start` | 운영 빌드 / 실행 |
| `npm run test:e2e` | Playwright E2E. 포트 3200에 구글 설정을 무효값으로 덮은 서버를 따로 띄우고 `/api/*`는 가짜 응답 — **실시트에 닿지 않는다**. 평소 dev 서버는 끄고 실행 |
| `npx tsc --noEmit` | 타입 검사 (린트 스크립트는 없음) |
| `node scripts/verify-local-only-routes.mjs` | `npm run build` 직후 실행. 개발 서버 전용 화면이 운영 빌드에 들어가지 않았는지 검사 |
| `node scripts/verify-notes-lib.mjs` | 말씀노트 토큰·기간 계산 검사 (시트 접근 없음) |

`scripts/`의 나머지 파일은 `.env.local`로 **실시트에 접속하거나 시트를 고칩니다.** 파일 머리말을 읽고 실행하세요.

## 배포

Vercel이 `main` 브랜치를 배포합니다. 작업은 `dev` 브랜치에서 하고 PR로 `main`에 머지합니다.
Vercel 환경변수에는 위 표에서 `REGISTRY_PASSWORD`를 뺀 값을 등록합니다.

교적부(`/registry`)·교사 현황(`/teachers`)은 파일 이름이 `page.local.tsx`이고, `next.config.ts`가 개발 서버에서만
`*.local.*` 파일을 라우트로 인식합니다. 그래서 운영 빌드에는 들어가지 않습니다(주소로 들어가도 404).

## 폴더 구조

```
src/
├── app/            화면(page.tsx)과 API(api/**/route.ts)
├── components/     화면별 컴포넌트, ui/(기본 프리미티브), common/(게이트·모달 등)
├── hooks/          React Query 훅 (polling·낙관적 업데이트)
├── api/            브라우저 → Route Handler fetch 함수
├── lib/            시트 클라이언트(sheets.ts), 날짜·그룹핑·연락처·말씀노트 유틸
└── types/          공용 타입
tests/e2e/          Playwright (가짜 응답)
guide/              사용 안내 캡처 작업 폴더 — 가짜 데이터로 촬영, 배포 안 됨 (guide/README.md)
public/guide/       사용 안내에 쓰는 완성 캡처
scripts/            시트 헤더 추가·검증 스크립트
docs/               개발 문서 (아래)
```

## 문서

| 문서 | 내용 |
|---|---|
| [AGENTS.md](AGENTS.md) | 항상 지킬 핵심 규칙 — 보안, 실시트 안전, 인증 게이트, 검증 순서 |
| [docs/architecture.md](docs/architecture.md) | 설계 상세 — 인증 구조, 시트·API·화면 설계, 상세 폴더 구조 |
| [CLAUDE.md](CLAUDE.md) | Claude Code용 — `AGENTS.md`를 불러오고 작업 방식만 적음 |
| [docs/coding-guidelines.md](docs/coding-guidelines.md) | 코딩 규칙과 금지 사항 |
| [docs/context-notes.md](docs/context-notes.md) | 작업 결정 기록 — 왜 그렇게 했는지 |
| [docs/migration-progress.md](docs/migration-progress.md) | 진행 기록 — 무엇을 어떤 순서로 했는지 |
| [docs/security-checklist.md](docs/security-checklist.md) | 커밋 전 보안 확인 |
| [docs/plans/](docs/plans/) | 기능별 spec·plan·verify |
| [guide/README.md](guide/README.md) | 사용 안내 캡처 다시 찍는 법 |
