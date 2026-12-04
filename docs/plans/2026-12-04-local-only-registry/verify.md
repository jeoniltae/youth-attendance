# 검증 기록: 교적부·교사 현황 개발 서버 전용

- 일시: 2026-12-04
- 기준: `737ec44` (작업 트리 깨끗함). 이번 기능 범위는 `4c6546f..HEAD` (12파일)
- 실시트: VERIFY 중 접속 없음 — 모든 서버를 구글 환경변수 무효값으로 띄우고 브라우저 `/api/*`는 가짜 응답(`guide/mock/data.json` 더미)

## 기본선 (regression-check)

| 명령 | 결과 |
|---|---|
| `npx tsc --noEmit` | exit 0 |
| `npm run test:e2e` | 26 passed (gates.spec의 `/registry`·`/teachers` 게이트 렌더 차단 포함) |
| `node scripts/verify-notes-lib.mjs` | 통과 |
| `npm run build` | exit 0. Route 표에 `/registry`·`/teachers`·`/api/stats/rates` 없음, 나머지 라우트 그대로 |

- E2E 로그의 hydration 경고 1건은 `/notes/c/[token]`(notes.spec 시계 고정 테스트)에서 나온 것으로, 이번 변경과 무관한 기존 경고

## 시나리오 (spec 1~6)

Playwright 스크립트로 확인(세션 임시 폴더, 저장소 밖). 게이트는 `sessionStorage` 토큰으로 통과.

### 운영 빌드 (`next start`, 포트 3302)
| 시나리오 | 폭 | 결과 |
|---|---|---|
| 3 직접 주소 `/registry`·`/teachers`·`/api/stats/rates` | — | 세 곳 모두 404 |
| 1 메인 헤더 교적부 버튼 | 1280 | 없음(링크 0개) |
| 1 모바일 메뉴 교적부 항목 | 360 | 없음(링크 0개) |
| 2 `/members` 교사 현황 버튼 | 360·1280 | 없음(링크 0개), 말씀노트 버튼은 있음 |
| 4 `/guide#members-teachers` | 360 | 페이지 열림, `교사 현황 보기` 0곳, 총무팀 카드 `등록 · 고치기 · 지난 출석 · 말씀노트 시상` |
| 레이아웃 | 1280·360 | 메인 버튼 줄·`/members` 버튼 줄에 빈 칸 없음(스크린샷 확인) |

- 오류: 페이지 에러 0건. 4xx는 `/_vercel/insights/script.js` 404뿐 — Vercel Analytics 스크립트는 Vercel에서만 제공되므로 로컬 `next start`에서 의도된 응답

### 개발 서버 (`next dev`, 포트 3301)
| 시나리오 | 폭 | 결과 |
|---|---|---|
| 5 직접 주소 | — | `/registry`·`/teachers` 200, `/api/stats/rates` 500(무효 구글 설정 — 라우트는 있음) |
| 5 메인 교적부 버튼 → `/registry` | 1280 | 버튼 있음, 누르면 이동해 `교역자 인증` 게이트 |
| 5 모바일 메뉴 교적부 항목 | 360 | 있음 |
| 5 `/members` 교사 현황 버튼 → `/teachers` | 360·1280 | 있음, 누르면 이동 |
| 6 `/guide#members-teachers` | 360 | `교사 현황 보기` 표시, 주소로 들어오면 펼쳐져 캡처 70 표시, 총무팀 카드 기존 문구 |

- 오류: 페이지 에러·콘솔 에러·4xx/5xx 0건(직접 주소 검사의 API 500 제외)

## 보안 기본선
- 범위 diff에 `.env*`·`docs/legacy-gas.json` 없음
- 추가된 줄에 전화번호·시트 ID 형태·개인키·서비스 계정·토큰 주소 패턴 0건

## 남은 리스크
- 데이터 API(`/api/students` 등)는 운영에 그대로 열려 있다 — spec 비목표, 별도 작업
- 배포 후 운영 도메인에서 세 주소 404·진입로 없음을 한 번 더 확인 (migration-progress "배포 후")
- BUILD 중(작업 1) `.env.local` dev 서버로 `/api/stats/rates`를 1회 호출했다(읽기 전용, 쓰기 없음). regression-check 안전 규칙상 피해야 할 경로라 VERIFY는 무효 구글 설정으로만 다시 확인했다
