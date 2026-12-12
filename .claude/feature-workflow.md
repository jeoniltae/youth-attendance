---
plans_dir: docs/plans
design: existing   # 기존 디자인 토큰(paper/ink/stamp/teal/gold/celebrate)·티켓 스타일 유지
test: npm run test:e2e  # auto는 `test` 스크립트만 찾아 test:e2e를 놓친다
base_branch: main  # 작업은 dev, Vercel 배포 기준은 main
---

# feature-workflow 프로젝트 설정 — 고등부 전자출석부

<!-- public 저장소다. 비밀값·실제 학생/교사 정보를 이 파일과 docs/plans/ 산출물에 적지 않는다. -->
<!-- 상세 규칙은 AGENTS.md(핵심 규칙)·docs/architecture.md(설계)와 docs/ 문서가 원본이다. 여기에는 "어느 단계에서 무엇을 확인하라"만 적는다. -->

## 후속 변경 (완료했거나 진행 중인 기능을 다시 고칠 때)
- 어디에 계획을 적을지 먼저 정한다 (2026-11-09 사용자 결정)

  | 상황 | 방식 |
  |---|---|
  | 같은 기능의 작은 수정, 작업 몇 개, 목표 그대로 | 기존 `plan.md`에 단계를 추가하고 상태를 `진행 중`으로 되돌린다 |
  | 목표나 화면이 새로 바뀜, 작업이 많음, 오래 지나서 손댐 | 새 폴더 `<plans_dir>/YYYY-MM-DD-<slug>/`에 spec·plan을 새로 만들고 원래 폴더를 링크한다 |
  | 다른 기능이 진행 중 | 새 폴더 (진행 중인 폴더가 섞이지 않게) |

- **계획을 먼저 보여 주고 승인을 받은 뒤 구현한다.** 사용자의 결정을 구현하며 해석이 필요하면(예: "3주 유예"의 범위) 구현 전에 묻는다. 구현 뒤에 계획을 쓰지 않는다 (2026-11-08 sermon-notes 8단계에서 순서를 거꾸로 해 생긴 교훈)
- 기존 `plan.md`에 단계를 추가할 때는 상태를 되돌리기 전에 `완료` 날짜를 그 단계 설명에 남기고, 리뷰 범위(기준 커밋)와 그 단계 전용 체크포인트를 적는다. 이전 체크포인트와 섞지 않는다
- 사람이 해야 할 확인(실제 기기·배포 후 확인 등)이 미체크로 남아 있으면 단계 추가 시 "남은 사람 확인"으로 따로 적어 무엇이 정말 남았는지 보이게 한다
## DEFINE
- 시트 구조(컬럼 추가·변경)가 바뀌는 기능이면 spec "영향 범위"에 바뀌는 시트·컬럼과 **실시트 반영 방법**(`scripts/`의 헤더 추가 스크립트 패턴)을 적는다
- 화면이 늘거나 바뀌면 어느 **인증 게이트**(session / registry / admin) 뒤에 두는지 spec에 적는다 (`docs/architecture.md` "인증 구조")
- 레거시 동작이 불분명할 때만 `docs/legacy-gas.json`을 참고한다. 실제 값은 spec에 옮기지 않는다

## PLAN
- 마지막 단계에 문서 갱신 작업을 넣는다: `docs/migration-progress.md`, `docs/context-notes.md`, `docs/architecture.md`(폴더 구조·API·화면 표가 바뀌면)
- 환경변수가 늘면 `.env.local.example`·`docs/security-checklist.md`(Vercel 등록 목록) 갱신 작업을 넣는다
- 이 워크플로우의 `plan.md`가 `docs/coding-guidelines.md` 7번의 "계획 + 체크리스트"를 대신한다(`checklist.md`를 따로 만들지 않는다)

## BUILD
- 코딩 규칙: `docs/coding-guidelines.md` (새 파일 상단 한국어 한 줄 주석, 문장 끝 콜론 금지 등)
- Next.js 코드는 `AGENTS.md` 지시대로 `node_modules/next/dist/docs/`의 해당 가이드를 먼저 확인한다
- 데이터 접근은 `src/lib/sheets.ts` 헬퍼, 그룹핑·날짜·연락처는 `src/lib/` 기존 유틸을 먼저 찾아 재사용한다
- 코드·주석·예시 데이터에는 더미 값만 쓴다(`홍길동`, `010-0000-0000`)
- 게이트 화면을 만들거나 고치면 데이터 훅 `enabled`뿐 아니라 **렌더 자체**를 인증 여부로 막는다 (`AGENTS.md` "인증 게이트" ⚠️ 항목)
- **커밋 시점 예외:** `docs/coding-guidelines.md` 9번("논리적 변경이 끝나면 요청 없이 커밋")은 이 워크플로우로 진행하는 기능에는 적용하지 않는다. BUILD 중에는 커밋하지 않는다 (2026-10-02 사용자 결정). **커밋·푸시는 사용자가 직접 한다** — SHIP에서도 커밋 메시지 초안만 제시하고 git commit·push를 실행하지 않는다 (2026-11-08 사용자 결정)

## VERIFY
- 기존 기능 영향도는 `regression-check` 스킬(`.claude/skills/regression-check/`)로 먼저 확인한다 — 실시트를 건드리지 않는 검사만 한다. 아래 실시트·dev 서버 확인은 그 뒤 필요할 때만
- 검증 명령: `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` (린트 스크립트 없음). `test:e2e`는 포트 3200에 자체 dev 서버를 띄우므로 평소 dev 서버를 끄고 실행한다
- 화면 확인 폭은 REVIEW "UI 리뷰" 표의 세 구간을 따른다(모바일 360·390 · 태블릿 768·1024 · PC 1280). REVIEW가 다시 띄우지 않도록 여기서 폭마다 남긴다
- 화면 확인은 `.env.local`로 띄운 `npm run dev`가 아니라, 구글 환경변수(`GOOGLE_SPREADSHEET_ID`·`GOOGLE_SERVICE_ACCOUNT_EMAIL`·`GOOGLE_PRIVATE_KEY`)를 무효값으로 덮어 띄운 `next dev` + `page.route` 가짜 응답으로 한다(`playwright.config.ts`의 webServer와 같은 방식, `AGENTS.md` "실시트 안전"). **게이트 화면을 건드렸으면** 두 경로를 모두 본다
  1. 주소창으로 직접 진입
  2. 다른 화면에서 데이터를 받은 뒤 이동해 진입 (캐시 누수는 이 경로에서만 드러난다)
- 브라우저 스크린샷에는 실데이터가 찍힐 수 있다. 저장소 안에 저장하지 않고 임시 폴더에만 둔다
- API를 바꿨으면 응답 형태를 확인하되, `.env.local` 서버가 아니라 위의 무효값 `next dev`에 보내거나 e2e의 `page.route` 가짜 응답으로 확인한다. 실시트 응답이 꼭 필요하면 아래 "사람이 할 확인"으로 넘긴다
- 실시트 쓰기 검사(더미 학생 등록·체크·삭제)는 Claude가 실행하지 않고 **"사람이 할 확인"으로 넘긴다**(`regression-check` 스킬 0절). 사람이 할 때는 **예배 시간을 피하도록** 안내한다 — 운영과 같은 서비스 계정의 분당 읽기 한도를 나눠 쓰고, Attendance는 동시 삭제 시 행 번호가 밀리는 문제가 남아 있다
- 화면 확인은 agent-browser 대신 Playwright 스크립트(`@playwright/test`의 chromium)로 해도 된다. 실제 이름·토큰·비밀번호는 출력하지 않고 개수·상태만 출력한다

## REVIEW
- `docs/security-checklist.md`의 "매 커밋 전 확인" 4항목을 diff와 스테이징 목록에 대조한다
  - 특히 `.env*`, `docs/legacy-gas.json`이 포함되지 않았는지, 실제 이름·연락처·주소·생년월일·시트 ID가 코드·주석·`docs/plans/`에 없는지
- 새로 만들거나 고친 데이터 API(`/api/*`)가 첫 줄에서 `requireRole`로 인증하는지, 화면 쪽 호출이 `apiFetch`를 쓰는지 본다(`docs/architecture.md` "인증 구조"). 응답에 화면이 쓰지 않는 연락처·주소·생년월일을 넣지 않았는지도 본다
- UI 리뷰 (전역 REVIEW 4번에 더해 확인한다)
  - 반응형 웹이라 모든 화면을 세 구간으로 본다. 폭은 코드가 쓰는 Tailwind 경계(`sm` 640px · `lg` 1024px)에 맞춘다

    | 구간 | 확인 폭 | 볼 것 |
    |---|---|---|
    | 모바일 | 360px · 390px(e2e와 같은 폭) | 한 손 조작, 터치 대상 44px 이상, 가로 스크롤 없음 — 교사가 예배 중 폰으로 출석을 체크한다 |
    | 태블릿 | 768px · 1024px(`lg` 경계) | `sm`·`lg`에서 레이아웃이 바뀔 때 어중간하게 깨지지 않는지, 표·차트가 잘리지 않는지 |
    | PC | 1280px | 표가 넓게 펼쳐질 때 빈 공간·정렬이 어색하지 않은지 |

  - 일관성 기준은 `src/app/globals.css`의 paper·ink·stamp·teal·gold·celebrate 토큰과 티켓 스타일이다. 새로 넣은 코드에 hex 색이나 임의 색을 직접 쓰지 않았는지 본다
  - 게이트 화면은 로그인 전 스크린샷·snapshot에 표·이름·숫자가 비치지 않는지 본다(`AGENTS.md` "인증 게이트" ⚠️, 다른 화면을 거쳐 들어온 경로 포함)
  - 출석 토글처럼 누르면 바로 시트에 기록되는 버튼은 옆 버튼과 붙어 있어 잘못 누르기 쉽지 않은지, 누른 뒤 상태가 바로 보이는지 본다

## SHIP
- `docs/migration-progress.md`에 완료 항목 추가 (무엇을 했고 무엇으로 확인했는지)
- 판단 근거가 있으면 `docs/context-notes.md` **맨 위**(목차 바로 아래)에 `(YYYY-MM-DD)` 날짜를 붙인 섹션 추가 + 목차 갱신
- 폴더 구조·API·화면·환경변수가 바뀌었으면 `docs/architecture.md` 해당 표 갱신
- 커밋 메시지는 기존 기록 형식을 따른다: `feat:`/`fix:`/`docs:` + 한국어 요약 + `-` 항목 나열
- **커밋은 사용자가 직접 한다.** 판정 → 문서 정리 → plan 상태 `완료` → 커밋 메시지 초안 제시에서 멈춘다 (2026-11-08 사용자 결정)
