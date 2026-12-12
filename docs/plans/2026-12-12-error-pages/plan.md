# 구현 계획: 404·오류 화면 디자인 (B안 — 길 잃은 양)

- spec: ./spec.md (`docs/plans/2026-12-12-error-pages/`)
- 상태: 리뷰 완료

## Context

`src/app`에 `not-found`·`error`·`global-error`가 없어 Next 기본 화면(영문·흑백)이 뜬다. 운영의 `/registry`·`/teachers` 404도 마찬가지다. 승인된 spec대로 B안(길 잃은 양) 시안을 기존 토큰으로 구현한다. 결과: 앱 톤의 404·오류·전역 오류 화면, 모바일 한 단 / PC(`lg`) 두 단.

## 설계 결정

1. **공용 레이아웃 컴포넌트 하나 + 캐릭터 컴포넌트 하나**
   - 동인: 404와 오류 화면의 배치가 같다 · not-found(서버)와 error(클라이언트) 양쪽에서 써야 한다 · 파일 수 최소
   - 안 A(선택): `ErrorScreen`(일러스트 카드 + 문구 + 버튼 슬롯, 훅 없는 순수 표시 컴포넌트라 서버·클라이언트 모두에서 import 가능) + `LostSheep`(SVG, `mood: "lost" | "asleep"`)
   - 안 B(버림): 화면마다 마크업 복사 — 반응형 수정이 두 곳에 갈라진다
2. **SVG 색은 Tailwind 토큰 클래스**(`fill-ink`, `fill-paper`, `stroke-ink/25`, `fill-celebrate`, `fill-teal/20`, `fill-stamp`) — coding-guidelines "인라인 스타일 금지"·REVIEW "hex 금지"를 지킨다. 시안의 `#ffffff`는 `fill-paper`로 바꾼다
3. **탭 제목은 React `<title>` 요소** — Next 16 문서(`03-file-conventions/not-found.md`)가 metadata 내보내기를 `global-not-found`에만 명시하므로, not-found·global-error 모두 `<title>`로 통일한다(global-error는 문서상 `<title>` 필수)
   - **VERIFY에서 바꿈**: 운영 빌드에서 not-found의 `<title>` 요소가 하이드레이션 뒤 루트 metadata 제목 뒤로 밀려 탭에 사이트 기본 제목이 떴다(dev·E2E에서는 안 보임). not-found는 `export const metadata`로 바꿔 운영 빌드에서 제목 1개만 남는 것을 확인. global-error는 루트 metadata가 없어 `<title>` 그대로
4. **global-error는 글꼴을 다시 불러오지 않는다** — 루트 layout의 `next/font` 변수가 없으니 시스템 글꼴로 대체된다. 거의 뜨지 않는 화면이라 글꼴 설정을 layout에서 떼어 내는(범위 밖 파일 수정) 대신 받아들인다. `globals.css`는 import해 색 토큰은 같다
5. **`export default`** — coding-guidelines는 named export를 요구하지만 Next 파일 규칙(`page`·`not-found`·`error`·`global-error`)은 default가 필수이고 기존 `src/app/page.tsx:46`도 default다. 공용 컴포넌트 2개는 named export
6. **진입 모션은 기존 `rise-in` 스태거만**(globals.css:195). 캐릭터 애니메이션 없음(spec 비목표). `motion-reduce:animate-none` 붙임

## 작업 목록

### 1단계: 404 화면 (수직 조각 — 가장 큰 덩어리를 먼저)
- [x] 작업 1: 양 캐릭터와 공용 레이아웃 컴포넌트
- [x] 작업 2: `app/not-found.tsx` + 404 E2E

### 체크포인트: 404
- [x] `npm run test:e2e` → `npx tsc --noEmit` 통과
- [x] 390·1280px 스크린샷(저장소 밖 임시 폴더)으로 시안과 비교 — 사용자 확인 후 다음으로

### 2단계: 오류 화면
- [x] 작업 3: `app/error.tsx`
- [x] 작업 4: `app/global-error.tsx`

### 체크포인트: 오류
- [x] `npx tsc --noEmit` 통과, 임시 예외로 두 화면 확인 후 임시 코드 되돌림(`git status`로 확인)

### 3단계: 문서
- [x] 작업 5: 문서 갱신

### 체크포인트: 완료
- [x] `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` 통과
- [x] spec 성공 기준 7개 충족
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 양 캐릭터와 공용 레이아웃 컴포넌트

**설명:** 시안 B의 SVG를 `LostSheep`(두리번 `lost` / 잠든 `asleep`)로, 카드+문구+버튼 배치를 `ErrorScreen`으로 만든다. `ErrorScreen` props: `mood`, `kicker`(예: "404 · 페이지 없음"), `title`, `description`, `actions`(ReactNode). 카드 안 장식(표지판·점선·풀밭·`404` 흐린 글자 또는 zZ)은 `mood`에 따라 그린다. 레이아웃: 기본 한 단 `max-w-[440px]` 가운데, `lg:` 두 단 `lg:max-w-[880px] lg:grid-cols-2`, 화면 세로 가운데 정렬(`min-h-dvh`).

**완료 기준:**
- [x] 두 컴포넌트에 hex·`style=` 없음, 장식 SVG는 `aria-hidden`, 양은 `role="img"`+`aria-label`
- [x] 데이터 훅·`apiFetch`·`"use client"` 없음 (서버 컴포넌트에서 import 가능)

**검증:**
- [x] `npx tsc --noEmit`
- [x] 수동 확인: `grep -nE "#[0-9a-fA-F]{3,6}|style=" src/components/common/{LostSheep,ErrorScreen}.tsx` 결과 없음

**의존:** 없음
**예상 파일:** `src/components/common/LostSheep.tsx`, `src/components/common/ErrorScreen.tsx`
**규모:** S

#### 작업 2: `app/not-found.tsx` + 404 E2E

**설명:** `ErrorScreen mood="lost"`에 제목 "길을 잃었나 봐요", 설명, 버튼 `next/link` 2개(`/` "출석 화면", `/guide` "사용 안내")와 `<title>페이지를 찾을 수 없어요</title>`. 서버 컴포넌트. 버튼 높이 44px 이상(시안 50px). E2E는 무효 환경변수 dev 서버(포트 3200)라 `/registry`가 존재하므로 **없는 주소**(`/this-page-does-not-exist`)로 본다.

**완료 기준:**
- [x] 없는 주소 응답이 404, 제목·두 링크(`href="/"`, `href="/guide"`)가 보인다
- [x] 390px·1280px에서 `scrollWidth - clientWidth === 0`, 1280px에서 일러스트와 제목이 같은 행(제목 `boundingBox().x` > 일러스트 오른쪽 끝)
- [x] 화면에 `/members`·`/registry`·`/teachers` 링크 없음

**검증:**
- [x] `npm run test:e2e` (새 `tests/e2e/not-found.spec.ts`, 패턴은 `tests/e2e/guide.spec.ts:148`의 가로 넘침 검사 재사용)
- [x] 수동 확인: 360·768·1024px 스크린샷을 저장소 밖 임시 폴더에 저장해 깨짐 확인

**의존:** 작업 1
**예상 파일:** `src/app/not-found.tsx`, `tests/e2e/not-found.spec.ts`
**규모:** S

#### 작업 3: `app/error.tsx`

**설명:** `'use client'`. props `{ error, unstable_retry }`(Next 16 문서 `03-file-conventions/error.md`). `ErrorScreen mood="asleep"`, kicker "ERROR · 일시적인 문제", 제목 "잠깐 쉬는 중이에요", 버튼 `<button onClick={() => unstable_retry()}>다시 시도</button>` + `/` 링크. `error`는 화면에 쓰지 않는다(lint 경고 피하려 `_error` 미사용 표기 또는 props에서 받지 않음).

**완료 기준:**
- [x] 화면에 `error.message`·`digest` 출력 없음 (코드에 `error.` 접근 없음)
- [x] 임시 예외 시 잠든 양 화면이 뜨고 "다시 시도"가 다시 그린다

**검증:**
- [x] `npx tsc --noEmit`
- [x] 수동 확인: 무효 환경변수 `next dev`에서 `/guide` 페이지 컴포넌트 첫 줄에 임시 `throw new Error("임시")` → dev 오류 오버레이를 닫고 화면 확인 → 임시 코드 되돌리고 `git diff src/app/guide` 비어 있음 확인 — VERIFY 기록: dev 확인은 BUILD에서 함(오버레이는 dev 전용)

**의존:** 작업 1
**예상 파일:** `src/app/error.tsx`
**규모:** XS

#### 작업 4: `app/global-error.tsx`

**설명:** `'use client'`, `<html lang="ko"><body className="bg-paper text-ink">`, `import "./globals.css"`, `<title>`. `ErrorScreen mood="asleep"`에 "다시 시도"(`unstable_retry`) + `/` 링크(레이아웃이 깨진 상황이라 `next/link` 대신 `<a href="/">`로 전체 새로 고침).

**완료 기준:**
- [x] `<html>`·`<body>`·`<title>` 포함, `error` 내용 출력 없음
- [x] `npm run build` 통과

**검증:**
- [x] `npx tsc --noEmit`, `npm run build`
- [x] 수동 확인: `src/app/layout.tsx` 본문에 임시 `throw` → 화면 확인 → 되돌리고 `git diff src/app/layout.tsx` 비어 있음 확인 — VERIFY 기록: layout 서버 throw는 정적 빌드를 깨뜨려 운영 빌드에서는 `providers.tsx`에 쿼리(`?temp-boom`)일 때만 던지는 임시 코드로 확인 후 백업본으로 되돌림

**의존:** 작업 1
**예상 파일:** `src/app/global-error.tsx`
**규모:** XS

#### 작업 5: 문서 갱신

**설명:** `docs/architecture.md` 폴더 구조(`app/`에 3파일, `components/common/`에 2파일)와 화면 구성 표(404·오류 행 또는 각주) 갱신. `docs/migration-progress.md` 완료 항목, `docs/context-notes.md` 맨 위에 `(2026-12-12)` 결정 섹션(B안 선택, error 내용 비노출, global-error 글꼴 포기, `<title>` 사용) + 목차.

**완료 기준:**
- [x] 세 문서에 반영, 실제 이름·비밀값 없음

**검증:**
- [x] 수동 확인: `git diff docs/` 검토
**의존:** 작업 2~4
**예상 파일:** `docs/architecture.md`, `docs/migration-progress.md`, `docs/context-notes.md`
**규모:** S

## 위험과 대응

| 위험 | 영향 | 대응 |
|------|------|------|
| dev 모드에서 404가 200으로 스트리밍될 수 있음 | 중 | not-found에 async·`loading.tsx`가 없어 스트리밍되지 않는다(문서 `not-found.md` 13행). E2E에서 상태 코드를 직접 검사해 확인, 실패 시 `npm run build && next start`(무효 환경변수)로 확인하고 E2E는 상태 검사 대신 화면 검사만 남긴다 |
| `template.tsx` 페이드 + `rise-in`(transform) 겹침 | 하 | 404·오류 화면에는 position:fixed 요소가 없어 containing block 문제 없음 |
| global-error에서 시스템 글꼴로 보여 어색함 | 하 | 결정 4로 수용, context-notes에 기록 |
| 임시 예외 코드가 남아 커밋됨 | 상 | 작업 3·4 검증에 `git diff` 빈 결과 확인을 넣었고, 체크포인트에서 `git status` 재확인 |
| 운영 `/registry` 404가 새 화면으로 안 나옴 | 중 | VERIFY에서 `npm run build` 뒤 무효 환경변수로 `next start` 띄워 `/registry` 확인(실시트 미접속) |

## 검토 기록
- 반론: "공용 `ErrorScreen`은 화면 2~3개뿐이라 추상화 과잉" → 반응형 두 단 배치를 두 곳에서 똑같이 유지해야 해 분리가 더 단순하다고 결론
- 고친 것: 404 E2E 경로를 `/registry`에서 없는 주소로 변경(E2E는 dev 서버라 `/registry`가 존재), 임시 예외 되돌림 확인을 "주의" 대신 `git diff` 빈 결과로 구체화
- 남긴 것: 없음

## 열린 질문
- 없음

## 리뷰 결과 (2026-12-12)

| # | 심각도 | 발견 | 결정 |
|---|---|---|---|
| 1 | 상 | `error.tsx` `출석 화면`이 `next/link`라 메인(`/`)에서 난 오류면 같은 경로라 오류 경계가 안 풀려 버튼이 먹지 않음 | 수정 — `<a href="/">`. 운영 빌드에서 `/?temp-boom` 임시 예외 → 버튼 → 메인 정상 표시 확인 후 임시 코드 되돌림 |
| 2 | 하 | 윗줄 한글이 시계 글꼴(라틴 전용)+자간 2px로 벌어짐 | 수정 — `kicker`를 `code`(시계 글꼴)·`label`(본문 글꼴·기본 자간)로 분리 |
| 3 | 하 | "선생님께 알려 주세요"인데 알릴 단서·로그 없음 | 수정 — digest를 "오류 코드"로 작게 표시(서버 오류만), `console.error` 기록 |
| 4 | 하 | E2E 탭 제목 검사는 dev 서버라 운영 head 순서 문제를 못 잡음 | 수정 — 테스트에 한계 주석 |

- 보안 점검: `security-review` 스킬이 `origin/HEAD` 없음으로 실패해 직접 수행 — 메시지 비노출, `dangerouslySetInnerHTML`·환경변수·데이터 API 없음, `.env`·legacy·실제 개인정보 없음
- UI 리뷰: 반응형·접근성·일관성·문구 통과(VERIFY 스크린샷 + 수정 뒤 390px 재확인), 게이트·데이터 상태·조작 안전은 해당 없음
- 재검증: tsc 0, E2E 113 passed, build 0, verify-local-only-routes 통과, 새 파일 hex·`style=` 없음
