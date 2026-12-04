# 교적부·교사 현황 운영 환경 제거 (로컬 개발 서버 전용)

- 작성일: 2026-12-04
- 상태: 승인됨 (2026-12-04)

## 배경 / 문제
교적부(`/registry`)와 교사 현황(`/teachers`)은 주소·생년월일·연락처를 한 화면에 모아 보여 준다.
지금은 비밀번호 게이트(registry / admin) 뒤에 있지만 운영 사이트에 계속 열려 있다.
운영에서는 이 두 화면이 필요 없으므로 아예 없애고, 관리 목적으로 로컬 개발 서버에서만 지금처럼 쓰려고 한다.

## 목표
- 운영(Vercel 운영·프리뷰) 빌드에 `/registry`, `/teachers`, `/api/stats/rates` 라우트가 존재하지 않는다(404)
- 운영 화면에 두 화면으로 가는 진입 버튼과 사용 안내가 보이지 않는다
- `npm run dev`에서는 두 화면·버튼·사용 안내가 지금과 똑같이 동작한다(게이트 포함)

## 비목표 (이번에 하지 않는 것)
- 데이터 API(`/api/students`, `/api/teachers`)에 서버 인증 추가 — 교적부가 보여 주던 데이터는 `/members`가 쓰는 이 API로 여전히 받을 수 있다. 별도 작업으로 남긴다
- 로컬 운영 빌드(`next build && next start`)에서 두 화면 보기 — 검토했지만 별도 플래그를 두면 Vercel에 잘못 넣었을 때 운영에 다시 열리므로 뺀다
- `REGISTRY_PASSWORD`·`registry` role 제거 — 로컬 게이트가 계속 쓴다
- 사용 안내 캡처 파일(`public/guide/70~73`)·촬영 목록(`guide/pages/shots.json`) 삭제 — 개발 서버에서 안내를 계속 보이므로 유지한다
- 두 화면 컴포넌트(`src/components/registry/`)·`getAttendanceRates` 정리 — 로컬에서 쓰고, `RateBar`는 `/history`도 쓴다
- 운영에서 404 대신 안내 화면 보여 주기

## 사용자 시나리오
1. 교사 → 운영 사이트 메인(`/`) → 헤더와 모바일 햄버거 메뉴를 연다 → `교적부` 버튼이 없다
2. 총무팀 → 운영 `/members`(관리자 통과) → 상단 버튼 줄을 본다 → `교사 현황` 버튼이 없다
3. 누구나 → 운영 주소창에 `/registry`, `/teachers`, `/api/stats/rates` 입력 → 404가 나온다
4. 교사 → 운영 `/guide` → 학생 관리 절·목차·총무팀용 카드를 본다 → `교사 현황` 항목과 문구가 없다. `/guide#members-teachers`로 들어와도 오류 없이 페이지가 열린다
5. 관리자 → 로컬 `npm run dev` → `/`의 교적부 버튼, `/members`의 교사 현황 버튼으로 들어간다 → 지금처럼 게이트가 뜨고, 통과하면 출석률(1년기준)·상/하반기 컬럼까지 채워진 표가 나온다
6. 관리자 → 로컬 `/guide` → `교사 현황 보기` 작은 주제가 지금처럼 보인다

## 설계 요약
- **로컬 기준은 개발 서버(`NODE_ENV === "development"`)** (대화에서 확정) — 설정할 값이 없어 실수로 운영에 켜질 일이 없다
- **라우트 제거는 `pageExtensions`** (대화에서 제안, 사용자 진행) — `next.config.ts`에서 개발 서버일 때만 `local.tsx`/`local.ts` 확장자를 인식하게 하고, 대상 파일을 `page.local.tsx`·`route.local.ts`로 바꾼다. 운영 빌드에는 라우트와 화면 코드가 아예 들어가지 않는다
- **버튼·안내 숨기기는 공용 상수 하나** — `src/lib/`에 `LOCAL_ONLY = process.env.NODE_ENV === "development"`를 두고 메인 교적부 버튼(헤더·모바일 메뉴), `/members` 교사 현황 버튼, 사용 안내 `members-teachers`(NAV 항목·작은 주제·총무팀 카드 문구)에 쓴다. 빌드 때 값이 박혀 운영 번들에서는 그 분기가 빠진다
- **사용 안내는 개발 서버에서만 표시** (대화에서 확정) — NAV에서 빠지면 `KNOWN_IDS`에서도 빠지므로 운영의 `#members-teachers` 주소는 알 수 없는 앵커로 무시된다
- 버린 안
  - 각 폴더 `layout.tsx`에서 `notFound()` — 화면 코드가 번들에 남고 API를 따로 막아야 한다
  - `proxy.ts`로 경로 차단 — 경로 목록과 실제 파일이 따로 놀 수 있다
  - 환경변수 플래그 — 운영에서 다시 켤 계획이 없다
  - 사용 안내 항목 완전 삭제 — 사용자 선택으로 개발 서버 표시 유지

## 영향 범위
- 설정: `next.config.ts` (`pageExtensions`)
- 라우트 파일 이름 변경: `src/app/registry/page.tsx`, `src/app/teachers/page.tsx`, `src/app/api/stats/rates/route.ts`
- 새 상수: `src/lib/` (예: `env.ts`의 `LOCAL_ONLY`)
- 화면: `src/app/page.tsx`(헤더·모바일 메뉴 교적부), `src/app/members/page.tsx`(교사 현황 버튼), `src/app/guide/page.tsx`(NAV·작은 주제·총무팀 카드)
- 인증 게이트: 변경 없음 — 로컬에서 `/registry`는 registry, `/teachers`는 admin 게이트 그대로
- 시트·환경변수: 변경 없음 (`REGISTRY_PASSWORD`는 Vercel에서 빼도 되지만 필수는 아님)
- 테스트: `tests/e2e/gates.spec.ts`의 `/registry`·`/teachers` 검사는 E2E가 `next dev`로 돌아서 그대로 유효. 운영 404는 `npm run build` 라우트 목록으로 확인
- 사용 안내 촬영: `guide/`는 `next dev -p 3100`으로 찍으므로 영향 없음
- 문서: `CLAUDE.md`(인증 구조·화면 표·폴더 구조·API·환경변수 설명), `docs/context-notes.md`, `docs/migration-progress.md`

## 성공 기준
- [x] `npm run build` 출력 라우트 목록에 `/registry`, `/teachers`, `/api/stats/rates`가 없다
- [x] 운영 빌드(`next start`)에서 세 주소가 404를 반환한다
- [x] 운영 빌드의 `/`(헤더·모바일 메뉴), `/members`, `/guide`에 교적부·교사 현황 진입로와 안내가 없다
- [x] `npm run dev`에서 시나리오 5·6이 지금과 같이 동작한다
- [x] `npm run test:e2e`, `npx tsc --noEmit` 통과

## 열린 질문
- Next 16.2.4에서 `pageExtensions`에 `local.tsx`와 `tsx`를 함께 넣었을 때 App Router가 `page.local.tsx`를 운영에서 무시하는지, 타입 검사(`.next/types`)가 문제를 내지 않는지 — PLAN에서 `node_modules/next/dist/docs/`로 확인한다
