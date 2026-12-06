# 검증 기록: 반별 담임·부담임 표시

- 대상: `d79f703` (작업 트리 깨끗), 비교 기준 `b6f5a4d`(기능 시작 전) — 변경 17파일
- 일시: 2026-12-06
- 실시트 접속: 없음 (E2E·화면 확인 모두 구글 환경변수 무효값 + `page.route` 가짜 응답)

## 실행한 명령

| 명령 | 결과 |
|---|---|
| `npm run test:e2e` | exit 0, **34 passed** (기존 28 + 이 기능 6) |
| `npx tsc --noEmit` | exit 0 |
| `node scripts/verify-notes-lib.mjs` | exit 0, 통과 |
| `npm run build` | exit 0, Compiled successfully |
| `node scripts/verify-local-only-routes.mjs` | exit 0, 운영 라우트 25개에 개발 전용 3개 없음 |

- E2E 서버 로그의 hydration 경고는 이 기능 전 코드(stash, 28개)에서도 같게 나온다 — 기존 문제 (BUILD 중 확인)

## 사용자 시나리오

| # | 시나리오 | 결과 | 수단 |
|---|---|---|---|
| 1 | 팝업에서 반 `2`·역할 `부담임` 저장 → 본문에 실림 | 통과 | E2E `homeroom.spec` |
| 2 | 팀을 `총무팀`으로 → 두 칸 사라지고 빈 값 저장 | 통과 | E2E(본문) + 코드 확인(서버 `normalizeHomeroom`도 비움) |
| 3 | 메인 1-1반 담임·부담임 칩 | 통과 | E2E |
| 4 | 부담임 없는 반 `부담임 없음` 칩 | 통과 | E2E |
| 5 | 배정 없는 반은 칩 없음 | 통과 | E2E |
| 6 | 360px 넘침 없음 | 통과 | E2E(`scrollWidth`) + BUILD 중 360·1280px 스크린샷(저장소 밖, 이후 `GradeSection` 변경 없음) |
| 7 | 반 배정 필드 없는 응답 | 통과 | E2E(필드 없는 교사로 메인 표시·팝업 열기) + 코드 확인(서버 `homeroomFromRow`) |

## regression-check (영향 영역)

| 영역 | 해당 | 결과 | 수단 |
|---|---|---|---|
| A 출석 토글 | 해당(`GradeSection`·`TeacherForm` 수정, 토글 로직은 미변경) | 통과 | E2E `attendance.spec` 롤백 + 코드 확인 |
| B 인증 게이트 | 해당(`/`·`/members` 내용 변경, 게이트 구성 미변경) | 통과 | E2E `gates.spec`(다른 화면 거쳐 이동) + 이 기능 E2E(직접 진입) |
| C 교사 수정·데이터 보존 | 해당 | 통과 | 코드 확인 — `teacherToRow` 11칸이 architecture 표 순서(J `Class`, K `Role`)와 일치, 목록 밖 반은 `(기존 값)` option으로 보존. 서버 쓰기는 E2E로 검사되지 않음(400 검증만 E2E) |
| D 집계 | 무관(`birthdays`는 필드 추가만) | — | — |
| E 말씀노트 토큰 | 무관 | 통과 | `verify-notes-lib` |
| F 보안 기본선 | 항상 | 통과 | diff에 `.env*`·`legacy-gas.json` 없음, 전화·키·토큰 패턴 0건, 테스트 이름은 더미 |

## 남은 리스크

- **헤더 스크립트 실행 전 배포:** 반 배정을 저장하면 J·K에 값은 써지지만 헤더가 없어 읽히지 않는다(화면은 칩 없음으로 정상). 배포 전에 `node scripts/add-teacher-class-headers.mjs` 실행 필요 — 사람이 할 확인
- **배포 직후 옛 화면 탭:** 새 버전 배포 전 JS를 그대로 연 탭에서 교사를 저장하면 본문에 반 배정이 없어 서버가 빈 값으로 저장한다(그 교사의 배정이 지워짐). 배정 입력이 배포 뒤에만 가능하므로 실제로는 배포 직후 짧은 구간만 해당 — REVIEW에서 판단
- 목록 밖 저장 값 보존은 코드 확인만, E2E 없음

## 사람이 할 확인

- 배포 전: 실시트 Teachers 헤더 A~I가 `ID, Session, Team, Name, Phone, Address, Birthdate, Notes, Lunar`인지 보고 헤더 스크립트 실행 (예배 시간 피해서)
- 배포 후: 교사 1명에게 반 배정 → 메인 휴대폰 화면에서 칩 확인

## REVIEW 후 재검증 (2026-12-06)

- 리뷰 수정 4건 반영 후 `npm run test:e2e` 37 passed, `npx tsc --noEmit`·`npm run build`·`verify-local-only-routes`·`verify-notes-lib` exit 0
- 남은 리스크 갱신: "헤더 스크립트 실행 전 배포"는 이제 반 배정 저장이 409로 거절되고 J·K를 건드리지 않음. "배포 직후 옛 화면 탭"은 헤더가 있으면 여전히 해당(옛 JS 본문엔 반 배정이 없어 빈 값 저장) — 배포 직후 짧은 구간만
