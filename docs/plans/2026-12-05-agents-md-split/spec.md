# AGENTS.md 핵심 규칙 분리

- 작성일: 2026-12-05
- 상태: 승인됨 (2026-12-05)

## 배경 / 문제
- `CLAUDE.md`가 약 45KB다. 폴더 트리·화면 표·API·시트 표까지 모든 세션에 통째로 읽힌다. 정작 어기면 사고가 나는 규칙(실시트 안전, 게이트 렌더 차단 등)은 긴 설명 사이에 묻혀 있다.
- `AGENTS.md`에는 `create-next-app`이 만든 Next.js 경고 블록만 있고, Claude Code는 이 파일을 자동으로 읽지 않는다. "Next 문서를 먼저 확인하라"는 규칙이 사실상 꺼져 있다.
- 실시트 안전 규칙은 `regression-check` 스킬 안에만 있다. 그래서 BUILD 단계에서 보이지 않았고, 2026-12-04 작업 중 `.env.local` 개발 서버로 실시트 API를 1회 호출한 일이 있었다(읽기만).

## 목표
- `AGENTS.md`를 "항상 지킬 핵심 규칙"으로 채운다. 도구와 상관없이 읽히는 짧은 문서로 만든다.
- `CLAUDE.md`는 `@AGENTS.md`로 그 규칙을 불러오고, Claude 작업 방식만 남긴다.
- 설계 상세는 `docs/architecture.md`로 옮겨 필요할 때만 읽는다.
- 정보는 하나도 잃지 않는다. 옮기기만 하고, 요약한 곳은 원문이 어디로 갔는지 링크로 남긴다.

## 비목표 (이번에 하지 않는 것)
- 문서 내용 자체의 정정이나 다시 쓰기. 옮기면서 발견한 오래된 문장(예: `/registry` 행의 "교사용(session) 열람 전용", 기술 스택의 `16.2.4`)은 고치지 않고 열린 질문에 적는다.
- `docs/coding-guidelines.md`·`context-notes.md`·`migration-progress.md`·`security-checklist.md`를 합치거나 재구성하는 일.
- 다른 AI 도구(Cursor·Codex 등) 설정 파일 추가.
- 검토했지만 뺀 것
  - `CLAUDE.md`만 줄이고 `AGENTS.md`를 두지 않는 안 → Next.js 블록이 이미 `AGENTS.md`에 있고 Next 업그레이드가 그 파일을 관리하므로, 그 파일을 핵심 규칙 자리로 쓰는 편이 자연스럽다.
  - 시트 표·인증 구조 본문을 항상 읽히게 두는 안 → 사용자 선택으로 architecture.md로 보낸다.

## 사용자 시나리오
1. 개발자(Claude) → 새 세션 시작 → `/memory`로 불러온 파일을 본다 → `CLAUDE.md`와 import된 `AGENTS.md`가 함께 보이고, `docs/architecture.md`는 자동으로 읽히지 않는다
2. 개발자 → 새 세션에서 "개발 서버로 출석 토글을 확인해도 돼?"라고 묻는다 → `.env.local` 서버는 실시트에 기록되니 무효 구글 설정 서버를 쓰라는 답이 `AGENTS.md` 규칙에 근거해 나온다
3. 개발자 → 새 화면을 만들며 Next API를 쓴다 → `AGENTS.md`의 Next.js 블록대로 `node_modules/next/dist/docs/`를 먼저 확인한다
4. 개발자 → 시트 컬럼이나 화면 경로를 알아야 한다 → `AGENTS.md` 문서 지도를 따라 `docs/architecture.md`의 해당 절을 연다
5. 기능을 마친 개발자 → feature-workflow SHIP 단계 → 설정 파일이 안내하는 대로 화면·API·폴더 표를 `docs/architecture.md`에서 갱신한다
6. 저장소 방문자 → README 문서 표를 본다 → 규칙은 `AGENTS.md`, 설계는 `docs/architecture.md`로 안내된다

## 설계 요약
- **나눠 담기: 규칙/설계 분리** (대화에서 확정)
  - `AGENTS.md`(약 5KB, 항상 읽힘): Next.js 블록(그대로) · 프로젝트 한 줄과 스택 · 보안(public 저장소, 개인정보·비밀값) · 실시트 안전 규칙 · 게이트 3종 한 줄 요약과 렌더 차단 ⚠️ · 개발 서버 전용 화면 규칙 · 검증 명령 순서 · 문서 지도
  - `CLAUDE.md`(약 1KB): `@AGENTS.md` · feature-workflow와 스킬 사용 방식 · "커밋은 사용자가 직접" 등 작업 방식
  - `docs/architecture.md`(약 40KB, 필요할 때): 인증 구조 상세 · 시트 구조 표 · TypeScript 타입 · 화면 표 · API · 폴더 구조 · 반응형 · 비즈니스 로직 · 환경변수 목록
- **옮기기 원칙** (대화에서 제안) — 원문 그대로 옮긴다. AGENTS.md의 요약 줄은 architecture.md의 해당 절로 링크한다.
- **Next.js 블록은 표시(`BEGIN/END`)와 내용을 그대로 둔다** (대화에서 제안) — Next 업그레이드 도구가 이 블록을 다시 쓸 수 있다.
- **참조 갱신** (대화에서 제안) — `CLAUDE.md`의 특정 절을 가리키던 8곳을 새 위치로 바꾼다.
- 버린 안: AGENTS.md 하나에 전부 넣기(크기 문제가 그대로 남음), `CLAUDE.md`를 여러 파일로 `@import`(결국 전부 항상 읽힘)

## 영향 범위
- 문서: `AGENTS.md`(채움), `CLAUDE.md`(축소), `docs/architecture.md`(신규)
- 참조 갱신: `.claude/feature-workflow.md`(5곳, 특히 PLAN·SHIP 의무의 "CLAUDE.md 표 갱신"), `.claude/skills/regression-check/SKILL.md`, `README.md`(2곳), `docs/yearly-sheet-operation.md`, `scripts/verify-sheets.mjs` 주석, `src/app/guide/page.tsx` 주석
- 코드 동작·시트·환경변수·인증 게이트: 변경 없음
- `docs/context-notes.md`·`migration-progress.md`의 과거 기록 속 "CLAUDE.md" 언급은 당시 기록이라 고치지 않는다

## 성공 기준
- [x] 옛 `CLAUDE.md`의 모든 내용 줄이 `AGENTS.md`·`CLAUDE.md`·`docs/architecture.md` 중 한 곳에 있다(스크립트로 줄 단위 대조, 요약으로 바뀐 줄은 목록으로 남김)
- [x] 새 세션 `/memory`에 `CLAUDE.md`와 `AGENTS.md`가 보이고 `docs/architecture.md`는 없다 (VS Code 확장의 `/memory`는 파일 목록을 보여 주지 않아, 새 세션에 파일을 읽지 않고 `AGENTS.md`에만 있는 문장을 답하게 하는 방법으로 확인한다)
- [x] 항상 읽히는 분량(`CLAUDE.md` + `AGENTS.md`)이 10KB 이하다
- [x] `CLAUDE.md`의 특정 절을 가리키는 참조가 남아 있지 않다(grep, 과거 기록 문서 제외)
- [x] 코드 변경은 주석뿐이며 `npx tsc --noEmit`, `npm run build`가 통과한다

## 열린 질문
- `@AGENTS.md` import가 이 환경(VS Code 확장)에서 실제로 불러와지는지는 VERIFY에서 `/memory`로 확인한다. 안 되면 `AGENTS.md` 내용을 `CLAUDE.md`에 두고 `AGENTS.md`는 그 내용을 가리키게 바꿀지 다시 정한다
- 옮기며 발견한 오래된 문장(기술 스택 버전, `/registry` 행 설명 등)은 별도 정정 작업으로 할지
