# 구현 계획: 사용 안내 — 이름 검색 절 추가

- spec: ./spec.md
- 상태: 완료

## 개요

`/guide`의 `출석 확인하기` 뒤에 `이름으로 찾아 체크하기` 절(id `search`)을 추가한다. 단계는 5개이고 단계마다 휴대폰 캡처(25~29번)가 하나씩 들어간다. 자주 묻는 것에는 "이름 검색이 안 보여요"를 추가한다. 검색 바는 터치 기기에서만 보이므로 캡처 도구에 "터치로 찍기"를 추가하고, 새 장면 5개만 그 방식으로 찍는다.

## 설계 결정

- **터치 장면은 Playwright로 찍는다** — PLAN 조사(2026-12-11)에서 agent-browser `set device "iPhone 12"`과 실행 인자 `--touch-events=enabled` 모두 `pointer: coarse`가 거짓으로 나왔다(spec 열린 질문의 대안으로 감). 저장소에 이미 있는 `@playwright/test`의 chromium은 `hasTouch`·`isMobile`을 켜면 `pointer: coarse`가 참이 된다(`tests/e2e/name-search.spec.ts` 99행 테스트로 확인됨). 그래서 `capture.mjs`에서 `shots.json`의 `"touch": true` 장면만 Playwright 브라우저로 연다.
- **동작·네모 측정 코드는 같이 쓴다** — 지금 `runAction`·`measureMarks`는 모두 "페이지에서 JS 실행"(`evalJs`)과 `wait`·`open`·`screenshot` 넷으로 이루어져 있다. 이 넷을 드라이버(agent-browser용, Playwright용)로 묶어 넘기고, 장면 동작(`click`·`fill`·`eval`…)과 `LOCATE`는 그대로 쓴다. 기존 42장은 agent-browser 드라이버로만 돌아 결과가 바뀌지 않는다.
- **안전장치는 Playwright 쪽에도 똑같이 둔다** — 같은 init script(가짜 데이터 + `intercept.js`)는 `context.addInitScript`로 넣고, 가로채기가 놓친 요청은 `context.route("**/api/**", abort)`로 끊는다. 시작 시 서버 점검(`assertServerDisconnected`)은 공통이다.
- **글자 입력은 기존 `fill` 동작을 쓴다** — 네이티브 setter + `input` 이벤트를 쓰는 방식이고, 검색 입력칸이 React `onChange`라서 그대로 동작한다. 새 동작은 만들지 않는다.
- **장면 번호 25~29, 가짜 데이터만** — 검색어와 결과는 `guide/mock/data.json`의 이름으로 고른다. 26·29 장면은 결과가 2~4명이고 출석한 사람과 안 한 사람이 섞이는 검색어로 정한다(촬영 때 확인하고 정함).
- **페이지는 기존 구조를 그대로 따른다** — `NAV`에 `{ id: "search", label: "이름 검색" }`를 `confirm` 뒤에 넣고, `GuideSection`·`GuideSteps`·`GuideStep`을 쓰고, `FAQ` 배열에 1개를 추가한다. `AUDIENCES`는 손대지 않는다(교사용 카드에서 빠짐).
- **E2E 숫자 갱신** — `guide.spec.ts` 76행 "절 7개"는 절이 8개가 되므로 고친다.
- plan mode는 쓰지 않고 이 파일에 바로 작성했다(읽기 전용 조사·도구 탐색만 함).

## 작업 목록

### 1단계: 터치 촬영 (위험한 것 먼저)
- [x] 작업 1: `capture.mjs`에 `"touch": true` 장면을 Playwright로 찍는 경로 추가
- [x] 작업 2: 장면 25~29를 `shots.json`에 추가하고 촬영·합성 → `public/guide/` 5장

### 체크포인트: 촬영
- [x] 새 캡처 5장을 사용자가 보고 확인 (검색 바·검색 화면이 실제처럼 보이고, 네모 위치가 맞고, 가짜 이름만 있는지) — 체크포인트에서 보여 드린 뒤 사용자가 커밋(`4f82e18`)하고 계속 진행
- [x] `git status`에서 기존 `public/guide/*.png`·`guide/output/*.png` 변경 0
- [x] 촬영 서버 로그의 `/api` 줄이 시작 점검 1줄뿐

### 2단계: 안내 페이지
- [x] 작업 3: `/guide`에 `이름 검색` 절·목차·자주 묻는 것 추가 + E2E

### 체크포인트: 페이지
- [x] `npm run test:e2e`·`npx tsc --noEmit` 통과
- [x] 360·1280px 화면 확인

### 3단계: 문서
- [x] 작업 4: `guide/README.md`·`docs/architecture.md`·`docs/migration-progress.md`·`docs/context-notes.md` 갱신

### 체크포인트: 완료
- [x] `npm run test:e2e` → `npx tsc --noEmit` → `npm run build` → `node scripts/verify-local-only-routes.mjs` 통과
- [x] spec 성공 기준 모두 체크
- [x] REVIEW 준비됨

## 작업 상세

#### 작업 1: 터치 장면 촬영 경로

**설명:** `capture.mjs`에서 브라우저를 다루는 부분(`open`·`eval`·`wait`·`screenshot`·`close`)을 드라이버 두 개로 나눈다. 지금의 agent-browser 드라이버와, 새로 만드는 Playwright 드라이버(chromium, 390×844, 배율 2, `hasTouch`·`isMobile`, 같은 init script, `/api/**` 차단)다. 장면에 `"touch": true`가 있으면 Playwright 드라이버로 찍고, 없으면 지금처럼 찍는다. 두 종류가 섞인 목록도 한 번에 돈다. Playwright 브라우저는 터치 장면이 있을 때만 띄우고 끝나면 닫는다.

**완료 기준:**
- [x] `"touch": true`인 시험 장면 하나(25번 초안)에서 `matchMedia("(pointer: coarse)")`가 참이고, 메인에 `이름 검색 열기` 버튼이 찍힌다
- [x] 기존 장면 하나(예: `20-confirm-class`)를 다시 찍어 합성한 결과가 지금 `guide/output/` 파일과 픽셀 단위로 같다. 다르면 비교 결과를 남기고, 그 파일은 되돌린다 — 바이트는 달랐지만(PNG 인코딩) 눈으로 같음을 확인하고 원본으로 되돌림
- [x] Playwright 쪽에서도 `/api/**` 요청이 서버에 닿지 않는다(촬영 서버 로그) — 촬영 9번에 `/api` 9줄, 모두 시작 점검(500)

**검증:**
- [x] `node guide/capture/capture.mjs 20-confirm-class <25번 id>` → `node guide/pages/compose.mjs` 같은 id → 결과 확인
- [x] 수동 확인: 촬영 서버(구글 환경변수 무효값, 포트 3100) 로그에 `/api` 줄이 시작 점검 1줄뿐

**의존:** 없음

**예상 파일:**
- `guide/capture/capture.mjs`

**규모:** S

#### 작업 2: 장면 25~29 촬영·합성

**설명:** spec 설계 요약의 단계 표대로 장면 5개를 `shots.json`에 추가한다. 모두 `"url": "/"`, `"touch": true`.
- 25 `search-open` — 메인 첫 화면, 네모는 `이름 검색 열기`
- 26 `search-type` — 열기 → 초성 입력 → 결과(2~4명). 네모는 입력칸과 결과 한 줄
- 27 `search-check` — 이름 줄 누름 → 검색어가 비고 `방금 체크 1명`이 보임. 네모는 방금 체크 줄
- 28 `search-undo` — 27 다음 상태에서 아래 알림이 보일 때(5초 안). 네모는 `실행 취소`
- 29 `search-absent` — 검색어 입력 → `미출석만` 켬. 네모는 `미출석만`

열리는 애니메이션(0.28초)이 끝난 뒤 찍도록 `wait`를 넣는다. 촬영한 뒤 compose로 `guide/output/`과 `public/guide/`에 반영한다. 화면에 개발 표시(React Query 개발도구 버튼 등)가 찍히면 `intercept.js` 맨 아래 숨김 CSS에 선택자를 추가한다.

**완료 기준:**
- [x] `public/guide/25-search-open.png` ~ `29-search-absent.png` 5장이 생기고, spec 단계 표의 장면과 맞는다
- [x] 이름은 `data.json`의 가짜 이름뿐이고, 개발 표시가 찍히지 않는다
- [x] 기존 캡처 42장 변경 0 (`git status`)

**검증:**
- [x] `node guide/capture/capture.mjs 25-search-open 26-search-type 27-search-check 28-search-undo 29-search-absent` → `node guide/pages/compose.mjs` 같은 id
- [x] 수동 확인: 완성본 5장을 열어 네모·문구·가짜 이름 확인 (사용자에게도 보여 줌)

**의존:** 작업 1

**예상 파일:**
- `guide/pages/shots.json`
- `guide/mock/intercept.js` (개발 표시가 찍힐 때만)
- `guide/output/25~29-*.png`, `public/guide/25~29-*.png` (새 파일)

**규모:** S

#### 작업 3: `/guide` 이름 검색 절·목차·자주 묻는 것

**설명:** `src/app/guide/page.tsx`에서 `NAV`의 `confirm` 뒤에 `search`를 넣고, `confirm` 절 뒤에 `GuideSection id="search" tag="이름 검색"`과 5단계를 넣는다. 제목·설명·힌트 문구는 spec 단계 표 그대로 쓴다. `FAQ`에는 "이름 검색이 안 보여요"를 추가한다(`이름 검색` 관련 항목이니 "내 이름 카드가 안 보여요" 뒤에 둔다). 각 캡처에는 무엇이 보이는지 적은 `alt`를 단다. `guide.spec.ts`의 절 개수(7→8)를 고치고 테스트를 추가한다.

**완료 기준:**
- [x] E2E: 목차·칩에서 `이름 검색`이 `출석 확인` 다음에 있고, `/guide#search`로 들어오면 이 절이 펼쳐진다
- [x] E2E: `교사용` 카드를 누르면 `search` 절은 펼쳐지지 않고, 자주 묻는 것에 "이름 검색이 안 보여요"가 있다
- [x] 360·1280px에서 새 절의 캡처·문구가 가로로 넘치지 않는다

**검증:**
- [x] `npm run test:e2e` (평소 dev 서버를 끄고), `npx tsc --noEmit`
- [x] 수동 확인: 구글 환경변수를 무효값으로 덮은 `next dev` + Playwright로 `/guide#search`를 360·1280px에서 스크린샷(저장소 밖 임시 폴더). 화면 밖으로 나간 요소 0개, 콘솔 에러 0개

**의존:** 작업 2 (캡처 파일 이름)

**예상 파일:**
- `src/app/guide/page.tsx`
- `tests/e2e/guide.spec.ts`

**규모:** S

#### 작업 4: 문서 갱신

**설명:** `guide/README.md`에 `touch` 필드, Playwright로 찍는 이유, 장면 번호 2x 범위(25~29 이름 검색)를 적는다. `docs/architecture.md`의 `/guide` 설명에 이름 검색 절을 추가한다. `docs/migration-progress.md`에는 항목을 추가하고(남은 사람 확인 포함), `docs/context-notes.md` 맨 위에는 "agent-browser 기기 흉내로는 pointer: coarse가 안 잡혀 터치 장면만 Playwright로 찍는다"를 날짜와 함께 적는다.

**완료 기준:**
- [x] 네 문서에 위 내용이 들어가고, `context-notes.md` 목차가 갱신된다
- [x] 문서에 실제 이름·비밀값이 없다

**검증:**
- [x] `npm run build`·`node scripts/verify-local-only-routes.mjs` (완료 체크포인트에서 전체 검증 순서로) — VERIFY에서 전체 순서로 실행, verify.md
- [x] 수동 확인: 문서 diff를 다시 읽음

**의존:** 작업 1~3

**예상 파일:**
- `guide/README.md`
- `docs/architecture.md`
- `docs/migration-progress.md`
- `docs/context-notes.md`

**규모:** S

## BUILD 중 결정 (2026-12-11)

- **터치 장면은 동작 줄이기(`reducedMotion: "reduce"`)로 연다** — 머리의 시계(NumberFlow)가 1초마다 숫자를 굴려 Playwright 캡처에서 끝자리가 도는 중에 찍혔다(3번 다 같음). 스크린샷 `animations: "disabled"`로는 안 잡혔고, NumberFlow는 동작 줄이기면 굴리지 않는다. 검색 화면 전환도 즉시 끝나므로 정지 캡처 결과는 같다
- **스크롤바 자리 차이** — agent-browser 캡처는 오른쪽에 스크롤바 자리(약 15px)가 비고, Playwright 모바일 캡처는 실제 휴대폰처럼 꽉 찬다. 새 5장이 실제 화면에 더 가깝고, 절이 따로라 나란히 비교되지 않으므로 그대로 둔다
- **배지 위치** — 꽉 찬 화면에서 오른쪽 끝에 닿는 네모는 ① 배지가 틀 밖으로 잘려, `guide/pages/frame.html`에서 넘친 만큼만 안쪽으로 들인다(예상 파일에 없던 수정). 기존 42장은 다시 합성하지 않아 바뀌지 않는다
- **검색어 `ㄷ`** — 오전 명단에서 강다온·신다솜(미출석)·이바다(출석) 3명. 27·28은 강다온 체크, 29는 미출석만으로 2명. 27은 알림이 사라진 뒤(5.8초) 찍어 방금 체크만 보이게 했다
- E2E 목차 순서는 칩의 `data-nav` 순서로 본다(칩 줄·왼쪽 목차가 같은 `NAV`로 그려짐). `evaluateAll`은 기다리지 않아 게이트가 풀린 뒤 읽도록 `toBeAttached`를 먼저 둔다
- Windows에서 `python`은 스토어 안내 프로그램이라 아무것도 하지 않는다 — 파일 수정은 node·Edit로

## 리뷰 결과 (2026-12-11, 대상 `05210e1`, 범위 `eb74354..HEAD`)

| # | 발견 | 처리 |
|---|---|---|
| 1 | 4단계 힌트 "알림이 사라졌으면 방금 체크 줄의 취소" — 방금 체크는 검색칸이 비었을 때만 보이고 검색 화면을 닫으면 비워짐 | 수정 — 검색칸을 비울 때 보이는 줄, 닫은 뒤에는 메인 카드를 다시 누르라고 |
| 2 | 1단계 힌트·자주 묻는 것 "PC는 Ctrl+F" — Mac은 ⌘+F | 수정 — "Ctrl+F(Mac은 ⌘+F)" |
| 3 | `frame.html` 배지 — 틀 밖까지 나간 네모(room < 0)는 `Math.max(0, room)` 때문에 안 들어옴 | 수정 — `-room`. 지금 5장은 room이 양수라 결과 이미지 같음(다시 합성 안 함) |
| 4 | `교사용` 카드가 이름 검색 절을 펼치지 않음 | 수용 — DEFINE 사용자 결정 |

- 보안: `security-review`는 `origin/HEAD`가 없어 실행 불가 → 직접 수행. 보안 체크리스트 4항목 이상 없음, `/api`·게이트 변경 없음, 캡처 도구 `page.evaluate`는 저장소 `shots.json` 문자열을 로컬 촬영 브라우저에서만 실행(기존 agent-browser `eval`과 같음)
- simplify: 변경이 작아 생략
- 수정 뒤 검증: E2E 95개·tsc·build·verify-local-only-routes 통과. 첫 실행은 깨진 개발 캐시(`.next/dev/types/routes.d.ts` 끝이 겹쳐 써짐, 개발 서버 API 404)로 E2E 6개·tsc·build가 실패 — `.next/dev`를 지우고 다시 돌려 통과. 이번 수정과 무관

## SHIP 판정 (2026-12-11, 대상 `672abee`)

- **GO** — 배포 델타는 `origin/main` 대비 이 기능 22파일(운영 코드는 `src/app/guide/page.tsx`와 캡처 PNG 5장, `origin/main`에만 있는 38개는 PR 병합 커밋으로 내용 차이 0, 의존성 변경 없음)
- `npm run test:e2e` 95개 통과(포트 3000 개발 서버를 사용자가 끈 뒤 실행), `npx tsc --noEmit` 0, `npm run build` 0(경고 0), `verify-local-only-routes` 통과
- 클라이언트 번들 `.next/static` JS 27개에 비밀값 0건, `npm audit --omit=dev` 30건은 모두 기존(의존성 변경 없음)
- 배포 후(사람): 휴대폰으로 `/guide#search`를 한 번 열어 캡처·문구 확인 (선택, 시트 영향 없음)

## 위험과 대응

| 위험 | 영향 | 대응 |
|------|------|------|
| Playwright와 agent-browser의 캡처 모양(글꼴·스크롤바·색)이 달라 새 5장만 어색해 보임 | 중 | 작업 1에서 기존 장면 하나를 Playwright로도 찍어 눈으로 비교하고(저장소 밖 임시 폴더), 차이가 크면 사용자에게 보여 주고 정한다 |
| DOM `el.click()`로는 검색 열기·줄 누르기·미출석만이 안 눌림 | 하 | PLAN 때 확인: 셋 다 `onClick`이라 기존 `click` 동작으로 눌린다(`onPointerDown`은 키보드 유지용) |
| 실행 취소 알림이 5초 뒤 사라져 28번 촬영 타이밍이 빠듯함 | 하 | 체크 직후 `wait`를 1초 이하로 두고 바로 찍는다. 부족하면 `64-attend-added`처럼 `eval`로 타이머만 막는다 |
| 열리는 애니메이션 중간에 찍힘 | 하 | 열기 뒤 `wait` 600ms 이상 |
| Playwright 쪽에서 가짜 응답을 우회한 요청이 서버에 닿음 | 상 | init script와 `/api/**` 차단을 agent-browser와 똑같이 둔다. 작업 1 완료 기준에서 서버 로그로 확인한다(서버도 무효 환경변수라 시트에는 닿지 않음) |

## 열린 질문

- 없음
