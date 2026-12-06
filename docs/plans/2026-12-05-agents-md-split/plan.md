# 구현 계획: AGENTS.md 핵심 규칙 분리

- spec: ./spec.md
- 상태: 완료 (2026-12-06 SHIP — deploy-gate GO `2b82fd6`. 이력: 리뷰 완료 — 5건 모두 수정, 검증 완료 `7e32403`)

## 개요
`CLAUDE.md`(45,469B, 496줄)를 세 파일로 나눈다.
- `AGENTS.md`(항상 읽힘): 어기면 사고가 나는 규칙
- `CLAUDE.md`(항상 읽힘): `@AGENTS.md`와 Claude 작업 방식
- `docs/architecture.md`(필요할 때 읽음): 설계 상세

옮기기만 하고 내용은 고치지 않는다. 그 다음 다른 문서와 주석에서 `CLAUDE.md`를 가리키던 곳을 새 위치로 바꾼다.

## 설계 결정
- **한 번에 옮긴다.** 세 파일을 같은 작업에서 만든다. 나눠서 하면 중간에 내용이 겹치거나 사라진 상태가 커밋될 수 있다. 정보가 빠지지 않았는지는 대조 스크립트로 확인한다.
- **원문 줄 그대로 옮긴다.** 각 내용이 어디로 가는지는 아래와 같다.

  | 원래 `CLAUDE.md` 절 (줄) | 갈 곳 |
  |---|---|
  | 보안 주의사항 (17–25) | `AGENTS.md` |
  | 관련 문서 (3–15) | `AGENTS.md` 문서 지도 (줄 그대로 두고 `docs/architecture.md` 항목을 추가) |
  | 인증 구조 ⚠️ 개발 서버 전용 항목, ⚠️ 렌더 차단 항목 | `AGENTS.md` (원문 그대로) |
  | 프로젝트 개요, 기술 스택 (27–41) | `AGENTS.md` (짧은 절) |
  | 핵심 설계 결정 중 나머지 (인증 구조 다른 항목 포함), 스프레드시트 DB 구조, 타입, 화면, 반응형, API, 폴더 구조, 비즈니스 로직, 환경변수 (43–496) | `docs/architecture.md` |

- **`AGENTS.md`에 새로 쓰는 줄은 세 종류뿐이다.**
  - 게이트 3종 한 줄 요약 (architecture.md 인증 구조로 링크)
  - 실시트 안전 규칙: regression-check 스킬 0절을 3~4줄로 요약한다. `.env.local` 서버에 접속하지 않고, 검증 서버는 GOOGLE_* 무효값으로 띄우며, `verify-notes-lib.mjs`를 뺀 나머지 scripts는 실시트에 닿는다는 내용이다.
  - 검증 명령 순서: `test:e2e` → `tsc` → `build` → `verify-local-only-routes.mjs`
- **Next.js 블록은 `BEGIN/END` 표시째 맨 위에 그대로 둔다.**
- **`CLAUDE.md`에 남기는 것:** 첫 줄 제목, `@AGENTS.md`, 그리고 작업 방식 몇 줄이다.
  - feature-workflow 설정 위치
  - BUILD 중 커밋하지 않으며 커밋·푸시는 사용자가 직접 한다
  - 설계 상세는 `docs/architecture.md`
- **대조 스크립트는 저장소 밖(scratchpad)에 둔다.** 한 번 쓰고 마는 도구라서다.
  - 방식: `git show HEAD:CLAUDE.md`의 빈 줄이 아닌 줄마다, 새 세 파일을 합친 텍스트에 그 줄이 그대로 있는지 확인한다.
  - 출력: 없는 줄 목록. 의도해서 바꾼 줄은 예외 목록으로 plan.md에 남긴다.
  - CRLF/LF를 정규화한 뒤 비교한다.

## 작업 목록

### 1단계: 나누기 (위험한 것 먼저)
- [x] 작업 1: `CLAUDE.md`를 `AGENTS.md`·`CLAUDE.md`·`docs/architecture.md` 세 파일로 나누기

### 체크포인트: 나누기
- [x] 대조 스크립트에서 빠진 줄 0개 (예외 목록 제외)
- [x] `CLAUDE.md`와 `AGENTS.md`를 합쳐 10KB 이하
- [x] **사용자 확인:** ~~새 세션에서 `/memory`~~ → VS Code 확장의 `/memory`는 메모리 설정 창이라 불러온 파일 목록을 보여 주지 않는다. 대신 새 세션에 "파일을 읽지 말고 컨텍스트만으로 `실시트 안전` 절 첫 항목을 적어 달라"고 물었고, `AGENTS.md`에만 있는 문장을 그대로 답했다(2026-12-06) — `@AGENTS.md` import 동작 확인. `docs/architecture.md`는 import하지 않으므로 자동으로 읽히지 않는다

### 2단계: 참조 갱신
- [x] 작업 2: 문서·설정이 가리키는 곳 갱신
- [x] 작업 3: 코드 주석이 가리키는 곳 갱신

### 체크포인트: 참조
- [x] 과거 기록 문서를 빼고 grep했을 때 `CLAUDE.md`의 특정 절을 가리키는 참조가 0개
- [x] `npx tsc --noEmit`, `npm run build`가 통과

### 3단계: 기록
- [x] 작업 4: 진행 기록과 판단 근거 남기기

### 체크포인트: 완료
- [x] spec 성공 기준 5개를 충족
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: CLAUDE.md를 세 파일로 나누기
**설명:** 위 설계 결정의 배치표대로 원문 줄을 옮긴다. `AGENTS.md`의 Next 블록 아래에 핵심 규칙 절을 채운다. `docs/architecture.md` 첫머리에는 한국어 한 줄 설명과 "규칙은 AGENTS.md"라는 안내를 둔다. `CLAUDE.md`는 줄인다. 셋 다 Edit/Write 도구로 쓴다(CLAUDE.md의 줄바꿈 형식을 유지한다).

**완료 기준:**
- [x] 대조 스크립트에서 빠진 줄이 0개다 (요약으로 대신한 줄은 예외 목록과 그 요약의 위치를 남긴다)
- [x] `CLAUDE.md` + `AGENTS.md` ≤ 10,240B이다 (`wc -c`)
- [x] `AGENTS.md`의 Next 블록이 원본과 바이트까지 같다

**결과 (2026-12-06):** 옛 비어 있지 않은 줄 432개 중 새 세 파일에 그대로 없는 줄 2개 — 둘 다 의도한 예외. 크기 `CLAUDE.md` 881B + `AGENTS.md` 6,842B = 7,723B, `docs/architecture.md` 41,835B
- 옛 13번 줄 "…이미 본 문서 아래 섹션에 정리되어 있습니다." → "…이미 `docs/architecture.md`에 정리되어 있습니다." (`AGENTS.md` 관련 문서, 위치 표현만 바꿈)
- 옛 25번 줄 `---` 구분선 → 문서가 나뉘어 필요 없음
- 새로 쓴 줄: `AGENTS.md` 머리말·실시트 안전 4줄·인증 게이트 요약 5줄·검증 순서 3줄·관련 문서의 architecture.md 항목, `docs/architecture.md` 머리말 2줄과 인증 구조의 AGENTS.md 안내 1줄, `CLAUDE.md` 작업 방식 5줄

**검증:**
- [x] `node <scratchpad>/check-split.cjs <프로젝트 경로>`: 빠진 줄 목록이 비어 있다 — 의도한 예외 2줄만 (VERIFY에서 기준 `fe76d43`으로 다시 대조)
- [x] `wc -c CLAUDE.md AGENTS.md docs/architecture.md`
- [x] `git diff --stat`: 세 파일만 바뀌었다
- [x] 수동 확인: 사용자가 새 세션에서 `/memory`를 연다 — `/memory`가 파일 목록을 보여 주지 않아 새 세션 질문으로 대신 확인(체크포인트 참조)

**의존:** 없음
**예상 파일:** `AGENTS.md`, `CLAUDE.md`, `docs/architecture.md`(신규)
**규모:** M

#### 작업 2: 문서·설정이 가리키는 곳 갱신
**설명:** 아래 위치의 "CLAUDE.md" 언급을 새 위치로 바꾼다.
- `.claude/feature-workflow.md` 5곳
  - 11번 줄 머리 주석
  - 27번 줄 인증 게이트 → `docs/architecture.md` "인증 구조"
  - 40번 줄 렌더 차단 ⚠️ → `AGENTS.md`
  - 57번 줄 화면 레벨 보호 → `docs/architecture.md`
  - 62번 줄 SHIP 표 갱신 → `docs/architecture.md`
  - PLAN 의무의 "`CLAUDE.md`(폴더 구조·API·화면 표가 바뀌면)" → `docs/architecture.md`
- `.claude/skills/regression-check/SKILL.md:76` → `docs/architecture.md` 표
- `README.md:63`·`README.md:109`의 문서 표 → `AGENTS.md`(규칙) 행과 `docs/architecture.md`(설계) 행으로 나눈다
- `docs/yearly-sheet-operation.md:31` → `docs/architecture.md`의 DB 구조

**완료 기준:**
- [x] 위 4개 파일에 `CLAUDE.md`의 특정 절을 가리키는 표현이 없다
- [x] README 문서 표에 `AGENTS.md`와 `docs/architecture.md` 행이 있고 두 링크가 실제 파일로 열린다

**검증:**
- [x] `grep -rn "CLAUDE.md" .claude README.md docs --include=*.md | grep -v "docs/context-notes.md\|docs/migration-progress.md\|docs/plans/"`: 남은 줄은 파일 자체를 소개하는 문장뿐이다
- [x] 수동 확인: 바꾼 곳마다 가리키는 절 제목이 새 파일에 실제로 있다

**의존:** 작업 1
**예상 파일:** `.claude/feature-workflow.md`, `.claude/skills/regression-check/SKILL.md`, `README.md`, `docs/yearly-sheet-operation.md`
**규모:** S

#### 작업 3: 코드 주석이 가리키는 곳 갱신
**설명:** 아래 두 곳의 주석을 바꾼다. 주석만 바꾸고 코드는 바꾸지 않는다.
- `scripts/verify-sheets.mjs:44` → `docs/architecture.md`
- `src/app/guide/page.tsx:6` → `AGENTS.md`의 렌더 차단 ⚠️

**완료 기준:**
- [x] `git diff`에서 바뀐 줄이 주석 두 줄뿐이다
- [x] tsc와 build가 통과한다

**검증:**
- [x] `npx tsc --noEmit`
- [x] `npm run build`
- [x] `node scripts/verify-local-only-routes.mjs`

**의존:** 작업 1
**예상 파일:** `scripts/verify-sheets.mjs`, `src/app/guide/page.tsx`
**규모:** XS

#### 작업 4: 진행 기록과 판단 근거 남기기
**설명:**
- `docs/context-notes.md` 맨 위에 "AGENTS.md 핵심 규칙 분리 (2026-12-05)" 섹션을 넣고 목차를 갱신한다. 담을 내용은 아래와 같다.
  - 나눈 이유: 크기, 그리고 규칙이 묻히는 문제
  - 무엇을 어디에 두는지에 대한 기준: "어기면 사고 → AGENTS.md"
  - 앞으로 표 갱신은 architecture.md에서 한다
- `docs/migration-progress.md`에 진행 중 항목을 넣는다.
- 두 파일 모두 CRLF 여부를 확인하고 그 형식을 유지한다.

**완료 기준:**
- [x] context-notes에 날짜가 붙은 섹션과 목차 항목이 있다
- [x] migration-progress에 항목이 있다

**검증:**
- [x] 수동 확인: `grep -n "AGENTS.md 핵심 규칙 분리" docs/context-notes.md docs/migration-progress.md`

**의존:** 작업 1~3
**예상 파일:** `docs/context-notes.md`, `docs/migration-progress.md`
**규모:** S

## 리뷰 결과 (2026-12-06, 범위 `fe76d43..6f57333`)

code-review 5건, 보안 점검(스킬은 `origin/HEAD`가 없어 직접 수행) 이상 없음. 사용자 결정으로 5건 모두 수정 — 3·4번은 spec 비목표("정정은 별도 작업")였지만 이번에 함께 고치기로 함

| # | 심각도 | 내용 | 처리 |
|---|---|---|---|
| 1 | nit | 항상 읽히는 `AGENTS.md` 기술 스택이 `Next.js 16.2.4` (실제 `package.json` 16.2.9) | 수정 — 16.2.9 |
| 2 | nit | `regression-check` 스킬 0절은 `verify-notes-lib.mjs`만 안전, `AGENTS.md`는 `verify-local-only-routes.mjs`도 안전이라고 해 서로 어긋남 | 수정 — 스킬 허용 표에 추가(`.next`만 읽음), 금지 행에서 제외 |
| 3 | 기존 | `docs/architecture.md` 화면 표 `/registry` 행이 "교사용(session) 열람 전용" (실제 registry 게이트) | 수정 — 교역자용(registry) 게이트 |
| 4 | 기존 | `/api/auth`·`AuthGateModal`·`useAuthGate` 설명이 role 2개(session/admin)만, `ADMIN_PASSWORD` 주석에 `/notes/summary` 빠짐 | 수정 — registry 추가(코드 `AuthRole` 3종 확인), `/notes/summary` 추가 |
| 5 | nit | `AGENTS.md`가 `.env.local` dev 서버 접속을 금지하는데 개발 서버 전용 화면은 어떻게 확인할지 없음 | 수정 — 무효 구글 설정 `next dev`로 확인한다는 한 줄 추가 |

수정 후: 줄 단위 대조(기준 `fe76d43`)에서 그대로 없는 줄 8개 = 기존 예외 2 + 위 수정 6줄. `CLAUDE.md` + `AGENTS.md` = 7,944B. 문서만 바뀌어 tsc·build·E2E는 다시 돌리지 않음

## 위험과 대응
| 위험 | 영향 | 대응 |
|------|------|------|
| `@AGENTS.md` import가 이 환경에서 불러와지지 않음 | 상 | 작업 1 체크포인트에서 사용자가 `/memory`로 확인한다. 실패하면 멈추고 두 대안 중 하나를 고른다. 하나는 핵심 규칙을 CLAUDE.md에 두고 AGENTS.md는 가리키게만 하는 안, 다른 하나는 반대 안이다 |
| 옮기다 줄을 빠뜨리거나 반쯤 고쳐 씀 | 중 | 줄 단위 대조 스크립트를 쓴다. 예외는 목록으로 남긴다 |
| 이미 열려 있는 세션은 옛 CLAUDE.md 기억으로 동작 | 하 | 새 세션부터 적용된다. 종료 보고에서 알린다 |
| Next 업그레이드가 AGENTS.md 블록을 다시 씀 | 하 | 블록 밖에 규칙을 두고 블록은 손대지 않는다 |
| CRLF 파일을 편집하다 줄바꿈이 섞임 | 하 | Edit 도구를 쓰고 `git diff --stat`로 줄 수 폭증이 없는지 본다 |

## 열린 질문
- 없음 (spec 열린 질문 중 import 동작은 작업 1 체크포인트에서 확인한다. 오래된 문장 정정은 이번 범위 밖이다)
