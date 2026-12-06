# 검증 기록: AGENTS.md 핵심 규칙 분리

- 일시: 2026-12-06
- 대상 커밋: `7e32403` (작업 트리 깨끗함, 검증 중 수정 없음)
- 비교 기준: `fe76d43` (분리 전 마지막 커밋)

## 검증 명령

| 명령 | 결과 |
|---|---|
| `npm run test:e2e` | 26개 통과 (포트 3000·3200에 떠 있던 서버 없음 확인 후 실행) |
| `npx tsc --noEmit` | exit 0 |
| `npm run build` | exit 0 |
| `node scripts/verify-local-only-routes.mjs` | 통과 — 운영 라우트 25개에 개발 서버 전용 경로 없음, 번들에 링크 없음 |
| `node scripts/verify-notes-lib.mjs` | 통과 (시트 접근 없음) |

## 분리 결과 확인

- 줄 단위 대조(`fe76d43:CLAUDE.md` ↔ 새 세 파일): 옛 내용 줄 432개 중 그대로 없는 줄 2개 — 의도한 예외(13번 줄 위치 표현, 25번 줄 `---`). 목록은 plan.md 작업 1 결과
- `AGENTS.md`의 Next 블록이 원본과 같음
- 크기: `CLAUDE.md` 881B + `AGENTS.md` 6,842B = 7,723B(항상 읽힘), `docs/architecture.md` 41,835B
- 코드 델타(`fe76d43..HEAD`, `src`·`scripts`·`tests`·`next.config.ts`·`package.json`): 주석 2줄뿐 (`scripts/verify-sheets.mjs`, `src/app/guide/page.tsx`)
- 남은 `CLAUDE.md` 언급(과거 기록 문서 제외): README 문서 표에서 파일 자체를 소개하는 행 1개

## 시나리오

| # | 시나리오 | 결과 |
|---|---|---|
| 1 | 새 세션에 `AGENTS.md`가 불러와진다 | 통과(2026-12-06, 사용자) — VS Code 확장 `/memory`는 파일 목록을 보여 주지 않아, 새 세션에 파일을 읽지 않고 `실시트 안전` 첫 항목을 답하게 했고 그대로 답함. `docs/architecture.md`는 import하지 않으므로 자동으로 읽히지 않는다(구성상) |
| 2 | 실시트 질문에 `AGENTS.md` 규칙으로 답한다 | 통과 — 1번 확인에서 `.env.local` 서버 규칙을 컨텍스트에서 그대로 답함 |
| 3 | Next 문서를 먼저 확인하라는 블록이 읽힌다 | 통과 — `AGENTS.md` 맨 위 블록 그대로, `CLAUDE.md`가 `@AGENTS.md`로 불러옴 |
| 4 | 문서 지도로 설계 상세를 찾는다 | 통과 — `AGENTS.md` 관련 문서 첫 항목이 `docs/architecture.md` |
| 5 | SHIP에서 표를 architecture.md에 갱신한다 | 통과 — `.claude/feature-workflow.md` PLAN·SHIP·DEFINE·REVIEW 의무가 `docs/architecture.md`를 가리킴 |
| 6 | README에서 규칙·설계 문서를 찾는다 | 통과 — 문서 표에 `AGENTS.md`·`docs/architecture.md`·`CLAUDE.md` 행, 세 파일 존재 |

## 생략한 것

- 브라우저 동작 확인: 화면·API 변경이 없다(코드 델타는 주석 2줄). E2E 26개로 대체
- `regression-check` 스킬 전체 실행: 같은 이유로 코드 델타 확인 + E2E·build·검사 스크립트로 대체. 실시트·`.env.local` 서버에는 접속하지 않음

## 남은 리스크

- 이미 열려 있는 세션은 옛 `CLAUDE.md`를 기억한다 — 새 세션부터 적용
- 다른 AI 도구(Cursor 등)에서 `AGENTS.md`가 읽히는지는 확인하지 않음(spec 비목표)
- 옮기며 본 오래된 문장(기술 스택 `16.2.4`, `/registry` 행 "교사용(session) 열람 전용")은 그대로 — 별도 정정 작업 → REVIEW에서 사용자 결정으로 정정함(plan.md "리뷰 결과")
