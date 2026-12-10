# 구현 계획: 출석체크 메인 이름 검색 (전체 화면 오버레이)

- spec: ./spec.md
- 상태: 완료
- 시안: 디자인 캔버스 "출석부 이름 검색 시안" `1. 전체 화면 오버레이` 페이지 (O1~O4, 오버레이 직접 써보기)

## 개요

메인(`/`)에 터치 기기 전용 `이름 검색` 열기 바와 떠 있는 검색 버튼을 두고, 누르면 전체 화면 오버레이가 열린다. 오버레이에서 초성 검색 → 한 줄 결과 → 탭으로 연속 체크, 방금 체크 목록·5초 실행 취소 알림, 열기·닫기·도장 애니메이션을 제공한다. 2차로 미출석만 보기 토글. 시트·타입·API는 바꾸지 않고, 새 요청도 없다(메인이 이미 받은 roster·attendance만 사용).

## 설계 결정

- **매칭은 순수 함수로 `src/lib/name-search.ts` 한 곳에.**
  - `matchName(name, query)` → 맞은 시작 위치(없으면 -1). 초성 자모·완성 글자 섞기, 공백 무시, 마지막 받침 없는 글자는 초성+중성만 비교(입력 중간 상태).
  - `searchMembers(items, query)` → 정렬(앞부분 일치 → 가나다 → 그룹 순서) + 강조용 `pre/hit/post`.
  - `toSearchItems(groups)` → `TopGroup[]`을 펼쳐 소속 라벨(`1학년 2반`·`교사 · 찬양팀`·`새친구`·`확인 필요`)을 붙인 목록. `allMembers` 재사용.
  - 단위 확인은 `scripts/verify-notes-lib.mjs`와 같은 방식의 `scripts/verify-name-search.mjs`(시트 접근 없음, `node:assert`). AGENTS.md "실시트 안전"의 안전 스크립트 목록에 추가.
- **오버레이는 항상 DOM에 둔다.**
  - `position: fixed; inset: 0`, 닫힌 상태는 `clip-path: inset(...)` + `pointer-events: none` + `inert` + `aria-hidden`.
  - 열기는 탭 처리 **안에서 동기로**: 시작 모양(누른 요소의 `getBoundingClientRect()`) 저장 → 열림 상태 → 입력칸 `focus({ preventScroll: true })`. iOS 키보드 조건(spec 설계 요약).
  - 열림 상태·검색어·방금 체크·알림은 오버레이 컴포넌트 안의 상태. `page.tsx`에는 열기 함수와 `toggle`·`attendedIds`·`isCheckable`·검색 대상만 넘긴다.
- **렌더 차단:** `page.tsx`의 기존 `isLoading`(인증 포함)이 true면 열기 바·떠 있는 버튼·오버레이 본문을 그리지 않는다. 오버레이 안 데이터 표시도 같은 조건.
- **터치 기기 판별:** CSS만으로(`pointer-coarse:` 변형으로 열기 바·떠 있는 버튼 표시). JS 분기 없음 → 서버 렌더와 첫 렌더가 같다. E2E는 `hasTouch`·`isMobile` 프로필에서 `(pointer: coarse)`가 실제로 맞는지 작업 2에서 먼저 확인한다(안 맞으면 에뮬레이션 방법을 바꾸고 plan에 기록).
- **기기 뒤로가기 닫기 (조건부):**
  - 열 때 `window.history.pushState({ nameSearch: true }, '')`(같은 주소), `popstate`가 오면 닫는다. `←`로 닫을 때는 `history.back()`으로 넣은 항목을 되돌려 기록 수를 맞춘다.
  - Next 16 문서(`01-app/01-getting-started/04-linking-and-navigating.md` "Native History API")상 `pushState`는 App Router와 통합된다.
  - **빼는 조건:** 뒤로가기 때 다른 화면으로 이동하거나, 메인이 다시 그려지며 스크롤·필터가 바뀌거나, 닫은 뒤 한 번 더 뒤로가기가 이전 화면으로 가지 않으면 → 이 기능을 빼고 `←` 버튼만 남긴다. 결과를 plan 메모와 `context-notes.md`에 남긴다.
- **애니메이션:** spec 표 그대로. 열기 280ms(본문 90ms 늦게), 닫기 200ms, 곡선 `cubic-bezier(.2,.8,.2,1)`. 도장은 기존 `stamp-down`(`globals.css`) 재사용, 내가 탭한 체크에만. 새 키프레임은 방금 체크 새 줄·알림 등장 2개. `motion-reduce:`로 모두 끔.
- **알림:** `UndoToast.tsx`, 5초(확정), 하나만, 남은 시간 막대는 알림이 바뀔 때마다 다시 시작(`key`로 재마운트).
- **E2E:** `tests/e2e/name-search.spec.ts`, 기존 `mock.ts` 가짜 응답. 터치 프로필 + 데스크톱 프로필, `reducedMotion: 'reduce'`. 열기 애니메이션 자체는 E2E로 시간 검사하지 않고 화면 확인(작업 5).
- **스킬:** `karpathy-guidelines`, `ponytail`(lite), `react-best-practices`. `design: existing`이라 `frontend-design`은 부르지 않는다(시안이 기준).

## 작업 목록

### 1단계: 기반
- [x] 작업 1: 매칭·검색 대상 함수와 단위 확인 스크립트
- [x] 작업 2: 열기 바·오버레이 골격(열기·닫기·포커스·터치 차단·게이트), 애니메이션 없이

### 체크포인트: 기반
- [x] `node scripts/verify-name-search.mjs`, `npx tsc --noEmit`, 기존 E2E 전부 통과 (E2E 69개 = 기존 64 + 신규 5)
- [x] 터치 프로필에서 열기 바가 보이고 데스크톱 프로필에서 안 보임, 열면 입력칸 포커스, 닫힌 오버레이가 메인 탭을 막지 않음 (E2E)
- [x] 사용자 확인 후 다음으로 진행 (2026-12-10 "계속")

### 2단계: 핵심 기능
- [x] 작업 3: 결과 목록·연속 체크·방금 체크·실행 취소 알림(5초)·지난 예배 잠금
- [x] 작업 4: 떠 있는 검색 버튼
- [x] 작업 5: 애니메이션 (열기·닫기·도장·방금 체크·알림·동작 줄이기)
- [x] 작업 6: 기기 뒤로가기로 닫기 (문제 시 빼고 `←`만)

### 체크포인트: 핵심 기능
- [x] spec 시나리오 1~12 E2E 통과 (이름 검색 21개, 전체 85개)
- [x] 360·768·1024px(터치) 넘침 없음, 열기·닫기·도장 흐름이 시안과 같음 (무효 환경변수 dev 서버 + 가짜 응답 화면 확인)
- [x] `npx tsc --noEmit`·`npm run build`·`verify-local-only-routes`·`verify-name-search` 통과
- [x] 남은 사람 확인 안내 (확인 자체는 사람 몫 — verify.md "사람이 할 확인"): 실제 iPhone Safari·안드로이드에서 탭 한 번에 키보드, 연속 체크 중 키보드 유지, 기기 뒤로가기
- [x] 사용자 확인 후 다음으로 진행 (2026-12-10 "계속")

### 3단계: 2차·마무리
- [x] 작업 7: 미출석만 보기 토글 (2차)
- [x] 작업 8: 문서 갱신

### 체크포인트: 완료
- [x] spec 성공 기준 모두 충족(사람이 할 확인 제외 — 남은 항목으로 표시)
- [x] `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` 통과 (E2E 86개, 이름 검색 22개)
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 매칭·검색 대상 함수와 단위 확인 스크립트

**설명:**
- `src/lib/name-search.ts`(새 파일)에 `matchName`·`searchMembers`·`toSearchItems`.
- `scripts/verify-name-search.mjs`(새 파일)로 확인: `ㅎㄱㄷ`→홍길동, `홍ㄱ`, `길동`, `이 영희`(공백), `김미`→김민지(입력 중간), `ㅋㅋ`→없음, 정렬(앞부분 일치 우선·가나다·같은 이름은 학년→교사→새친구), 강조 위치, 소속 라벨.
- AGENTS.md "실시트 안전"의 안전 스크립트 목록에 `verify-name-search.mjs` 추가.

**완료 기준:**
- [x] 위 경우가 모두 assert 통과
- [x] 새 파일 상단에 한국어 한 줄 주석, 더미 이름만 사용
- 메모(BUILD): 교사 소속 라벨은 메인 그룹 이름을 따라 `선생님 · 총무팀` (spec 예시의 `교사 · 찬양팀`과 표기만 다름). 검사 스크립트가 node에서 바로 돌도록 `name-search.ts`는 `@/` 별칭의 실행 코드를 가져오지 않고 타입만 가져온다(`allMembers` 대신 같은 펼치기를 직접). 안전 스크립트 목록은 AGENTS.md와 함께 `regression-check` 스킬(SKILL.md)에도 추가

**검증:**
- [x] `node scripts/verify-name-search.mjs`, `npx tsc --noEmit`

**의존:** 없음
**예상 파일:** `src/lib/name-search.ts`(신규), `scripts/verify-name-search.mjs`(신규), `AGENTS.md`, `.claude/skills/regression-check/SKILL.md`
**규모:** S

#### 작업 2: 열기 바·오버레이 골격

**설명:**
- `SearchLauncher.tsx`(새 파일): 요약바와 필터칩 사이, `pointer-coarse:`에서만 보임. 입력칸 모양 버튼(`이름 검색` + `초성 가능`).
- `SearchOverlay.tsx`(새 파일): 항상 마운트, 닫힘 = 숨김 + `pointer-events: none` + `inert`. 위에 `←` + 입력칸, 출석 줄(`오전 예배 · 출석 N / M`), 본문은 안내 문구까지만.
- 열기: 탭 처리 안에서 동기로 열림 + 입력칸 포커스. 닫기: `←` → 검색어 비움. 열린 동안 배경 스크롤 잠금, 닫을 때 메인 스크롤 위치 유지.
- 접근성: `role="dialog"`·`aria-modal`·`aria-label`.
- `page.tsx`: 기존 `isLoading`이 false일 때만 열기 바·오버레이 데이터 표시.
- E2E 시작: 터치/데스크톱 프로필에서 `(pointer: coarse)` 실제 값부터 확인.

**완료 기준:**
- [x] 터치 프로필 열기 바 보임 / 데스크톱 안 보임
- [x] 열면 입력칸 포커스, `←`로 닫힘
- [x] 닫힌 상태에서 메인 카드·필터칩 탭 정상(오버레이가 가로채지 않음)
- [x] 게이트 통과 전 다른 화면을 거쳐 와도 오버레이·열기 바에 데이터 없음
- 메모(BUILD): Playwright `hasTouch`+`isMobile` 프로필에서 `(pointer: coarse)`가 true로 잡힘(첫 E2E로 확인). 닫힌 오버레이는 `inert`라 포커스를 못 받으므로 `open()`이 DOM의 `inert`를 먼저 직접 풀고 동기로 포커스한다. React 19라 `forwardRef` 대신 `ref` prop

**검증:**
- [x] `npx tsc --noEmit`, `npm run test:e2e` (기존 + 신규, 69 통과)

**의존:** 작업 1
**예상 파일:** `src/components/attendance/SearchLauncher.tsx`(신규), `src/components/attendance/SearchOverlay.tsx`(신규), `src/app/page.tsx`, `tests/e2e/name-search.spec.ts`(신규)
**규모:** M

#### 작업 3: 결과 목록·연속 체크·방금 체크·알림

**설명:**
- 검색어 있으면 결과 한 줄 목록(이름 강조·소속·상태 `체크`/`출석 ✓`), 없으면 방금 체크 목록 또는 안내, 결과 없음 문구.
- 미출석 탭 → `toggle` → 검색어 비움 → 입력칸 다시 포커스, 방금 체크 앞에 추가(중복 제거, 최대 6). 출석 탭 → 해제, 검색어 유지. `pointerdown` 기본 동작 막아 포커스 유지.
- `UndoToast.tsx`(새 파일): `이름 출석 · 실행 취소` / `이름 출석 취소 · 되돌리기`, 5초, 하나만, 되돌리기 = `toggle` 한 번 더.
- 방금 체크 `취소` = 해제 + 목록에서 제거. 닫으면 방금 체크·알림 비움.
- `isCheckable` false: 상태 잠금 표시, 탭 무시, 알림 없음.
- 30초 폴링으로 다른 교사가 바꾼 상태가 결과에 반영(도장 없음).

**완료 기준:**
- [x] spec 시나리오 2~7·9·10·11 E2E 통과
- [x] 출석 수(요약바·오버레이)가 체크·취소에 맞게 바뀜 (오버레이 수를 E2E로 확인, 요약바와 같은 `attendedCount`를 씀)
- 메모(BUILD): `page.tsx`의 `toggleMember`가 토글했는지 boolean을 돌려줘 오버레이가 알림·방금 체크를 띄울지 정한다. `UndoToast`는 `visualViewport`로 키보드 높이를 재서 키보드 바로 위에 뜬다. E2E 가짜 서버는 토글 POST를 상태에 반영해 GET이 돌려주도록 바꿨다(토글 뒤 재조회가 고정 응답이면 낙관적 반영이 되돌아가 출석 수가 안 바뀜). 개발 서버의 React Query Devtools 로고가 오른쪽 아래 알림 버튼을 가려 `buttonPosition="bottom-left"`로 옮김(`providers.tsx`, 운영 빌드엔 없음)

**검증:**
- [x] `npm run test:e2e` (80 통과 = 기존 64 + 이름 검색 16), `npx tsc --noEmit`

**의존:** 작업 2
**예상 파일:** `src/components/attendance/SearchOverlay.tsx`, `src/components/attendance/UndoToast.tsx`(신규), `src/app/page.tsx`, `tests/e2e/name-search.spec.ts`
**규모:** M

#### 작업 4: 떠 있는 검색 버튼

**설명:**
- 열기 바가 화면 위로 사라졌을 때만 오른쪽 아래에 보임(IntersectionObserver, `FloatingSummaryBar` 방식). `pointer-coarse:` 전용.
- 탭 → 그 자리에서 오버레이 열기(시작 모양 = 버튼). 메인 스크롤 이동 없음.

**완료 기준:**
- [x] 스크롤 전 안 보임 / 스크롤 후 보임 / 탭 → 열림 + 포커스, 닫으면 같은 스크롤 위치 (E2E 시나리오 8)
- 메모(BUILD): `SearchFab.tsx`로 따로 뺐다. 모든 화면 공통인 `맨 위로` 버튼이 같은 오른쪽 아래(`bottom-5`)에 있어 그 위(`bottom-20`)에 쌓는다. 열기 바(`이름 검색 열기`)와 이름이 겹치지 않게 접근성 이름은 `이름 검색`

**검증:**
- [x] `npm run test:e2e` (이름 검색 17 통과)

**의존:** 작업 2
**예상 파일:** `src/components/attendance/SearchFab.tsx`(신규) 또는 `SearchLauncher.tsx`에 함께, `src/app/page.tsx`, `tests/e2e/name-search.spec.ts`
**규모:** S

#### 작업 5: 애니메이션

**설명:**
- 열기·닫기: 시작 모양 rect → `clip-path` inset ↔ 0, 입력칸 줄 `top`·좌우 여백 transition, `←`·출석 줄·본문 페이드(본문 90ms 늦게, 살짝 위에서). 280ms / 200ms.
- 도장: 내가 탭한 체크의 상태 표시에 `stamp-down` 재생(폴링 변경은 재생 안 함).
- 방금 체크 새 줄 등장 220ms, 알림 아래에서 등장 200ms + 5초 막대. `globals.css` 키프레임 2개 추가.
- 출석 수는 기존 `RollingNumber`.
- `motion-reduce:`로 모두 즉시 전환. 입력 중 결과에는 움직임 없음.

**완료 기준:**
- [x] 화면 확인: 열기·닫기·도장·방금 체크·알림 흐름이 시안 "오버레이 직접 써보기"와 같음 (무효 환경변수 dev 서버 + 가짜 응답, 애니메이션 10배 느리게 프레임 캡처, 스크린샷은 저장소 밖)
- [x] `reducedMotion: 'reduce'` E2E 통과(동작 결과 동일) + 움직임 켠 E2E 1개(열기·체크·닫힌 뒤 `visibility: hidden`)
- 메모(BUILD): 움직임은 `globals.css`의 `.search-overlay` 규칙(`data-open`·`data-instant`)이 맡고, 동작 줄이기면 전환 시간을 0으로. 열 때 누른 요소 자리를 재서 `flushSync`로 시작 모양을 전환 없이 먼저 반영한 뒤 같은 탭 처리 안에서 포커스·열림(iOS 조건 유지). 닫힘 끝에 `visibility: hidden`(200ms 지연) — 줄어든 오버레이가 열기 바 자리에 겹쳐 남는 문제 방지. 떠 있는 버튼처럼 좁은 시작 모양(120px 미만)에서는 입력칸 폭을 맞추지 않는다. 새 키프레임은 `recent-in`·`toast-timer`, 알림 등장은 기존 `rise-in`. 360·768·1024px 가로 넘침 0

**검증:**
- [x] `npm run test:e2e` (82 통과), `npx tsc --noEmit`, 화면 확인

**의존:** 작업 3, 4
**예상 파일:** `src/components/attendance/SearchOverlay.tsx`, `src/components/attendance/UndoToast.tsx`, `src/app/globals.css`
**규모:** M

#### 작업 6: 기기 뒤로가기로 닫기 (조건부)

**설명:**
- 열 때 `pushState`(같은 주소), `popstate` → 닫기, `←` 닫기는 `history.back()`.
- 먼저 Next 16 문서 "Native History API"를 다시 보고 구현.
- 확인: 뒤로가기 → 오버레이만 닫히고 메인(스크롤·필터·세션) 그대로 → 한 번 더 뒤로가기 → 이전 화면. `←` 닫은 뒤 뒤로가기도 이전 화면.
- **문제가 생기면 이 작업을 되돌리고 `←` 버튼만 남긴다.** spec 성공 기준의 해당 항목을 "뒤로가기 미지원"으로 바꾸고 이유를 메모·`context-notes.md`에 남긴다.

**완료 기준:**
- [x] 위 확인 E2E 통과 — 구현 유지(문제 없음)
- 메모(BUILD): 열 때 `history.pushState({ nameSearch: true }, "")`(주소 그대로). Next 16은 `pushState`를 감싸 자기 기록 상태(`__NA`·트리)를 복사해 넣고, 돌아올 때 새로고침 없이 같은 트리로 복원한다(`app-router.js` 확인). `popstate`면 오버레이만 닫고, `←`는 `history.back()`으로 쌓은 기록을 걷어낸 뒤 닫는다(안 그러면 다음 뒤로가기가 한 번 헛돎). E2E: 뒤로가기 → 오버레이만 닫힘·주소·스크롤·필터 그대로 → 한 번 더 → 이전 화면, `←` 뒤 뒤로가기 → 바로 이전 화면. 실제 안드로이드 뒤로 버튼·iOS 가장자리 스와이프는 사람이 할 확인

**검증:**
- [x] `npm run test:e2e`

**의존:** 작업 2
**예상 파일:** `src/components/attendance/SearchOverlay.tsx`, `tests/e2e/name-search.spec.ts`
**규모:** S

#### 작업 7: 미출석만 보기 토글 (2차)

**설명:**
- 출석 줄 오른쪽 `미출석만` 토글(`aria-pressed`). 켜면 결과에서 출석한 사람 숨김, 체크하면 바로 빠짐. 닫으면 끔(다음에 열 때 꺼진 상태).

**완료 기준:**
- [x] spec 시나리오 13 E2E 통과
- 메모(BUILD): 켠 상태에서 결과가 모두 출석이면 `“검색어”와 맞는 사람은 모두 출석했어요`(이름이 없는 경우와 구분). 토글 버튼도 `pointerdown` 기본 동작을 막아 키보드 유지

**검증:**
- [x] `npm run test:e2e`

**의존:** 작업 3
**예상 파일:** `src/components/attendance/SearchOverlay.tsx`, `tests/e2e/name-search.spec.ts`
**규모:** S

#### 작업 8: 문서 갱신

**설명:**
- `docs/architecture.md`: 메인 화면 설명(검색 오버레이), 폴더 구조(새 컴포넌트·`name-search.ts`·`verify-name-search.mjs`).
- `docs/migration-progress.md`: 항목 추가.
- `docs/context-notes.md` 맨 위: 세 안 비교와 오버레이 채택, clip 방식·iOS 포커스·닫힌 상태 터치 차단, 뒤로가기 결과.
- spec 성공 기준 체크, plan 상태 갱신.

**완료 기준:**
- [x] 위 문서 반영, 실제 이름·비밀값 없음

**의존:** 작업 1~7
**예상 파일:** `docs/architecture.md`, `docs/migration-progress.md`, `docs/context-notes.md`, `docs/plans/2026-12-07-main-name-search/*`
**규모:** S

## 위험과 대응

| 위험 | 영향 | 대응 |
|---|---|---|
| iOS에서 열기 탭 후 키보드가 안 뜸 | 높음 | 탭 처리 안 동기 포커스, 입력칸 항상 마운트. 실제 기기 확인은 사람 확인 항목 |
| 닫힌 오버레이가 메인 탭을 가로챔 | 높음 | `pointer-events: none` + `inert`, E2E로 메인 탭 확인(시안에서 실제로 겪음) |
| Playwright 터치 프로필에서 `(pointer: coarse)`가 안 맞음 | 중간 | 작업 2 첫 단계에서 확인, 안 맞으면 에뮬레이션 방법 변경 후 기록 |
| 뒤로가기 기록이 Next 라우터와 꼬임 | 중간 | 작업 6 조건부, 문제 시 `←`만 |
| 게이트 뒤 캐시 데이터 노출 | 높음 | `isLoading`(인증 포함) 분기, 다른 화면 경유 E2E |
| 오버레이가 30초 폴링·낙관적 업데이트와 엇갈림 | 중간 | `useAttendance`의 `attendedIds`·`toggle`만 사용, 자체 출석 상태 두지 않음 |

## 열린 질문

- 없음 (뒤로가기: 조건부 구현, 알림 5초 — 2026-12-10 확정)

## 리뷰 결과 (2026-12-10, 대상 `08f803e..d491882`)

code-review 9건 — 7건 수정(1번은 부분 수정), 2건 수용. security-review 스킬은 `origin/HEAD`가 없어 실행되지 않아 직접 점검했다(위험 API 0건, `/api` 변경 없음, 기록 상태는 `{ nameSearch: true }`뿐, 보안 체크리스트 4항목 이상 없음). simplify는 생략.

| # | 지적 | 결정 | 수정 / 확인 |
|---|---|---|---|
| 2 | `실행 취소`가 지금 상태를 뒤집어, 그 사이 다른 교사가 해제했으면 다시 출석시킴. 잠기면 아무 일 없이 알림만 사라짐 | 수정 | 체크 직후 상태 그대로일 때만 되돌림, 잠겨서 못 하면 알림 유지. E2E(창 포커스 재조회로 다른 교사 해제) — 수정 전 실패 확인 |
| 5 | 방금 체크 `취소`도 지금 상태를 뒤집음, 잠겨도 살아 보임 | 수정 | 지금 출석이고 체크 가능할 때만 `취소` 표시, 잠기면 잠김 배지. 위와 같은 E2E |
| 4 | 방금 체크에서 취소 → 되돌리기 하면 목록에서 빠진 채 남음 | 수정 | 알림에 `wasRecent`를 담아 되돌릴 때 다시 넣음. E2E — 수정 전 실패 확인 |
| 3 | 입력 중 "이민" → "임"처럼 받침으로 붙은 다음 첫소리 때문에 결과가 깜빡임 | 수정 | 마지막 글자 받침이 다음 글자 초성으로 넘어가는 경우(겹받침 포함) 매칭. `verify-name-search` 7개 추가 — 수정 전 실패 확인 |
| 6 | ←로 닫자마자 다시 열면 늦게 온 popstate가 새 오버레이를 닫음 | 수정 | ←의 `back()` 신호는 무시, 그 전에 다시 열었으면 신호가 온 뒤 기록을 쌓음. E2E(같은 처리 안에서 ←·열기) — 수정 전 실패 확인 |
| 1 | 폴링 실패(`isError`)로 오버레이가 사라지면 쌓아 둔 기록이 남음 | 부분 수정 | 오버레이가 열린 채 사라지면 기록을 걷어냄. 오류 때 오버레이 유지는 메인 목록이 오류 화면이 되는 기존 동작과 어긋나 하지 않음. E2E(clock + 500) — 수정 전 실패 확인 |
| 8 | 잠긴 줄(`disabled`)을 탭하면 키보드 유지 처리가 안 돌아 키보드가 내려갈 수 있음 | 수정 | `aria-disabled`로. E2E를 붙였지만 Chromium은 수정 전에도 포커스가 남아 이 문제를 재현하지 못함 — 회귀 방지용, 실기기 확인은 사람 몫 |
| 7 | 공백 있는 이름이 결과에서 붙어 보임 | 수용 | 실제 명단에 드묾 |
| 9 | 인라인 `style`이 코딩 규칙 "인라인 스타일 금지"에 걸림 | 수용 | 누른 위치·키보드 높이처럼 실행 중에 재는 값이라 클래스로 쓸 수 없음. 기존 코드에도 같은 용도가 30곳 넘게 있음 |

- 재검증: `npx tsc --noEmit`·`npm run test:e2e`(91 passed = 86 + 리뷰 5)·`verify-notes-lib`·`verify-name-search`·`npm run build`·`verify-local-only-routes` 모두 exit 0. 레이아웃 변경 없음(방금 체크 `취소` 표시 조건만) — 화면은 E2E로 대신

## SHIP 판정 (2026-12-10, `fd7b6e8`)

- 판정: GO — 배포 델타 6커밋 18파일(운영 코드 8), 의존성 변경 없음, `origin/main`에만 있는 36개는 PR 머지 커밋(내용 차이 0)
- `npx tsc --noEmit`·`npm run build` exit 0(경고 0), `npm run test:e2e` 91 passed, `verify-name-search`·`verify-notes-lib`·`verify-local-only-routes` 통과
- `.next/static` JS 27개에 `.env.local` 값 0건·키 이름 패턴 0건
- `npm audit --omit=dev` 30건(moderate 12 / high 15 / critical 3) — 의존성 변경이 없어 모두 기존
- 배포 후(사람): 실제 iPhone Safari·안드로이드에서 탭 한 번에 키보드, 연속 체크 중 키보드 유지, 알림이 키보드 위, 뒤로 버튼·가장자리 스와이프로 닫힘 (예배 시간 피해서, 체크는 테스트 후 취소)

## 후속 수정 (2026-12-10, SHIP 뒤)

- 떠 있는 검색 버튼 크기를 `맨 위로` 버튼과 같게 — 버튼 `size-13` → `size-11`(44px), 아이콘 `size-6` → `size-5` (사용자 요청). 위치·간격(16px) 그대로
- `npx tsc --noEmit`·`npm run build`·`verify-local-only-routes` 통과, `npm run test:e2e` 91 passed. 무효값 `next dev` + 가짜 응답으로 390·1024px에서 두 버튼 모두 44×44·같은 x 위치 실측
