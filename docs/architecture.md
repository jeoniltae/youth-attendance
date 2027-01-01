# 고등부 전자출석부 — 설계 상세

인증 구조·시트 구조·타입·화면·API·폴더 구조·환경변수를 모은 참고 문서입니다. 항상 지킬 규칙(보안·실시트 안전·게이트 렌더 차단·검증 순서)은 루트 `AGENTS.md`에 있습니다.
화면·API·폴더 구조·환경변수가 바뀌면 이 문서의 해당 표를 갱신합니다.

## 핵심 설계 결정

### Google Sheets 연동 방식
Netlify Functions 대신 Vercel을 선택한 이유는 크레딧 기반 과금이 아닌 리소스 기반 과금 방식이라
이 프로젝트의 사용 패턴(월 4회, 6시간, 20명 동시 접속)에서 무료 플랜으로 충분히 운영 가능하기 때문입니다.
Next.js Route Handlers가 서버 사이드에서 Google Sheets API를 호출하므로 Service Account 키가 브라우저에 노출되지 않습니다.

### 실시간 동기화 전략
Google Sheets는 WebSocket을 지원하지 않으므로 Polling 방식을 사용합니다.
- **Polling 간격**: 30초 (다른 사람의 변경사항을 감지)
- **Optimistic Update**: 내 클릭은 즉시 UI에 반영, 서버 저장은 백그라운드 처리
- 출석 버튼 클릭 → UI 즉시 반영(0ms) → 서버 저장(~300ms) → 실패 시 롤백

### 인증 구조
비밀번호 게이트를 세 단계로 분리합니다. 레거시 GAS는 구글 계정 관리자 승인이 있어야
출석부 화면 자체를 볼 수 있었는데, 새 앱도 동일한 수준으로 공개 화면을 보호합니다.

- **교사용 게이트**(`session` role): `/`(출석체크)·`/history`(출석 현황)·`/birthday`(생일자)
  공개 3화면과 `/guide`(사용 안내) 진입 시 `PublicGate` 컴포넌트가 비밀번호를 요구합니다.
  여러 교사가 공유해서 아는 비밀번호(`SESSION_PASSWORD`)이며, 통과하면 서버가 `auth_session` 쿠키를
  심고 `sessionStorage`에 통과 표시 `session_token`을 둔다(한 번 통과하면 이 화면들 공통, 탭을 닫으면 다시 로그인).
- **교역자용 게이트**(`registry` role): `/registry`(교적부) 진입 시 별도 비밀번호
  (`REGISTRY_PASSWORD`)를 요구합니다. 교적부는 주소·생년월일·부모 연락처를 한 화면에 모아
  보여줘서 교사 전체가 아는 비밀번호로 열어두기엔 범위가 넓다는 판단입니다. `registry_token`
  으로 저장되며, 문구가 교사용과 달라야 해서 `PublicGate`를 쓰지 않고 `/teachers`처럼
  `AuthGateModal`을 직접 띄웁니다(취소 버튼 → `/`).
- **관리자용 게이트**(`admin` role): `/members`(학생·교사 데이터 수정)·`/teachers`(교사 명단
  열람)·`/notes/summary`(말씀노트 시상 명단)·`/absentees`(장결자 관리) 진입 시 별도 비밀번호(`ADMIN_PASSWORD`)를 요구합니다. `admin_token`으로 별도 저장되어
  교사용 인증과 섞이지 않습니다.
- **세 게이트는 서로 독립입니다.** 관리자라고 교적부가 자동으로 열리지 않고, 교사용을 통과해도
  교적부는 다시 물어봅니다(의도된 동작). 메인 화면의 교적부 버튼은 (개발 서버에서) 모두에게
  보이며, 권한이 없으면 모달에서 막힙니다.
- ⚠️ 개발 서버 전용 화면(교적부·교사 현황)과 게이트 렌더 차단 규칙은 `AGENTS.md` "인증 게이트"에 있습니다.
- 세 게이트 모두 `POST /api/auth { password, role, tab }`로 검증하고, `useAuthGate(role)` 훅 +
  `AuthGateModal` 컴포넌트를 공유합니다 (`src/hooks/useAuthGate.ts`,
  `src/components/common/AuthGateModal.tsx`, `src/components/common/PublicGate.tsx`).
- **말씀노트 체크 화면은 게이트 없이 반별 비밀 토큰 링크로 엽니다**(`/notes/c/[token]`). 토큰은
  `HMAC-SHA256(NOTES_QR_SECRET, "오전-1-2")` 앞 16자라 저장하지 않고, 서버가 Students의 반 목록으로
  계산해 찾습니다. 토큰 API만 예외적으로 서버가 범위를 강제합니다 — 그 반 학생의 id·이름만 내려주고,
  저장 시 같은 반 소속과 날짜(지금 기수의 지난 일요일, 새 기수 시작 후 21일까지는 지난 기수 포함 — `checkableSundays`)를 검증합니다. 주소가 분석 도구로 나가지 않도록 `SiteAnalytics`가 토큰을 가립니다. 비밀값이 유출되면 교체 후 QR을 전부
  다시 인쇄합니다. 주소가 곧 권한이므로 토큰·QR URL을 저장소에 남기지 않습니다.
- **데이터 API는 서버가 확인합니다**(2026-12-11, `docs/plans/2026-12-11-privacy-hardening/`).
  - 로그인에 성공하면 role별 쿠키(`auth_session`·`auth_registry`·`auth_admin`, `HttpOnly`·`SameSite=Strict`)를
    심는다. 쿠키 안에는 role·만료 시각·**탭 열쇠**가 `AUTH_SECRET`으로 서명돼 있다. 탭 열쇠는 화면이 만들어
    `sessionStorage`(`auth_tab`)에 둔다.
  - 데이터 API는 첫 줄의 `requireRole(request, roles)`(`src/lib/auth.ts`)가 쿠키 서명·만료·role과 요청 헤더
    `X-Auth-Tab`이 쿠키 속 열쇠와 같은지를 모두 확인하고, 아니면 시트를 읽기 전에 401과
    `X-Auth-Required: <role,…>` 헤더를 돌려준다. 그래서 탭을 닫으면 어느 화면이든 다시 로그인해야 하고,
    새 탭 주소창으로 API를 열어도 401이다.
  - 화면은 `apiFetch`(`src/api/http.ts`)로 헤더를 붙인다. 401을 받으면 해당 role 통과 표시를 지우고
    `auth:expired` 이벤트를 보내 `useAuthGate`가 게이트를 다시 띄우고 캐시를 비운다.
  - 만료: 교사용 12시간 고정(태블릿에 출석 화면을 띄워 두므로 미사용 만료 없음). 교적부·관리자는 30분이고,
    인증된 요청마다 다시 채운다. 화면도 입력이 30분 없으면 로그아웃하고, 입력이 있으면 1분에 한 번
    `GET /api/auth?role=`로 갱신한다.
  - 로그인 시도 제한: 틀리면 1초 늦게 답하고, 같은 IP·같은 role로 15분 안에 10번을 넘게 시도하면 15분 동안 429
    (`src/lib/login-throttle.ts`, 서버 메모리 기준). 비밀번호 비교 전에 세어 동시 요청도 막고, 맞으면 그 role 기록만 지운다.
  - 같은 role로 다른 탭에서 로그인하면 쿠키가 덮여 먼저 연 탭은 다시 로그인해야 한다(수용한 한계).
  - API별 허용 role: 출석 조회·명단(`roster`)·기간 출석·생일자·요약은 session, 출석 저장은 session·admin,
    학생·교사 CRUD·장결 지정·해제·장결자 집계·통계·개인 통계·말씀노트 집계는 admin, `/api/registry`는 registry,
    `/api/stats/rates`는 registry·admin. `/api/notes/class`만 토큰으로 예외.

## 스프레드시트 DB 구조

스프레드시트는 해마다 새로 만듭니다(학년이 1/1에 올라감). 연도별 시트 ID는 `GOOGLE_SPREADSHEET_IDS`(JSON)로, 대신 쓸 올해 시트는 `GOOGLE_SPREADSHEET_ID`로 관리합니다. 쓰기는 한국 시간 올해 시트에만, 날짜가 든 읽기는 그 날짜의 연도 시트로 갑니다(`src/lib/sheet-year.ts`). 운영 절차는 `docs/yearly-sheet-operation.md`. (저장소에는 값을 커밋하지 않음)

### Students 시트
| 컬럼 | 타입 | 설명 |
|------|------|------|
| ID | string | `2025-1-2-001` 형식 (연도-학년-반-순번) |
| Session | string | `오전` \| `오후` |
| Grade | string | 1, 2, 3 (학년) |
| Class | string | 반 번호 |
| Name | string | 학생 이름 |
| Phone | string | 학생 연락처 — 자유 문자열. 폼은 `PhoneInput`이 `010-0000-0000` 형태로 하이픈을 붙이지만 시트 값을 일괄 정규화하지는 않는다 |
| ParentPhone | string | 부모 연락처 — 한 칸에 `010-0000-0000(모),010-0000-0000(부)`처럼 **관계 표기와 복수 번호**가 들어있는 칸이 있다. 구분자는 쉼표와 줄바꿈 둘 다 쓰이므로 쪼갤 때는 `splitPhones` 사용 |
| Address | string | 주소 |
| Birthdate | string | 생년월일 (YYYY-MM-DD) |
| School | string | 학교명 |
| Teacher | string | 담당 교사(옛 자유 입력). 2026-12-07부터 화면은 이 값을 쓰지 않고 교사 반 배정·`새친구반` 팀으로 보여 준다. 학생 저장은 열 때 값을 그대로 다시 써서 보존만 한다 |
| Notes | string | 비고 |
| 출석률 | string | 출석률(%) — 실제 운영 시트 헤더가 한글, 컬럼명 그대로 표기 |
| 세례 | string | `미세례` \| `유아세례` \| `입교` \| `학습` \| `세례` (빈 값 허용) — 실제 운영 시트 헤더가 한글, 컬럼명 그대로 표기. **검증 없는 자유 문자열이라 목록 밖 값(`모태신앙` 등)이 실제로 섞여 있다** — `StudentForm`이 `(기존 값)` option으로 보존하므로 화면에서 값이 사라지진 않는다 |
| gender | string | `남` \| `여` — 실제 운영 시트 헤더가 영문 소문자, 컬럼명 그대로 표기 |
| 장결지정일 | string | P열. `YYYY-MM-DD`면 그날부터 장결, 비어 있으면 아니다. 형식이 다르거나 없는 날짜면 장결로 보지 않는다. 머리글은 사람이 P1에 직접 입력한다 |

- 학생 저장(`studentToRow`)은 A~O 15칸만 쓴다. `장결지정일`은 지정·해제 API만 쓰고, 칸은 1행 머리글로 찾는다(한 명은 `updateCells`, 여러 명은 `updateRowsCells`로 쓰기 요청 1번). 머리글이 없으면 장결자가 없는 것으로 동작하고 지정·해제는 409로 거절한다.

### Teachers 시트
| 컬럼 | 타입 | 설명 |
|------|------|------|
| ID | string | 교사 ID |
| Session | string | `오전` \| `오후` |
| Team | string | `교역자` \| `총무팀` \| `예배지원팀` \| `1학년교사` \| `2학년교사` \| `3학년교사` \| `인턴교사` \| `새친구반` |
| Name | string | 교사 이름 |
| Phone | string | 연락처 |
| Address | string | 주소 |
| Birthdate | string | 생년월일 (YYYY-MM-DD) |
| Notes | string | 비고 |
| Lunar | string | `TRUE` \| `FALSE` — Birthdate가 음력 날짜인지 여부. 실시트에는 없어 Phase 8-B 전환 시 추가 필요 (Attendance의 `Type` 컬럼과 동일 패턴, `scripts/add-teacher-lunar-header.mjs`로 추가) |
| Class | string | 담당 반 번호(Students `Class`와 같은 형식). 빈 값 = 미배정. 학년교사 팀만 가진다(학년은 `Team`에서 얻음) — **J열 고정** |
| Role | string | `담임` \| `부담임` \| 빈 값 — **K열 고정**. 한 반 기준은 담임 1·부담임 0~1이지만 강제하지 않는다 |

- 교사 저장(`teacherToRow`)은 헤더 이름이 아니라 **A열부터 순서대로** 쓴다. 그래서 칸 순서가 위 표와 같아야 한다.
- `Class`·`Role` 실시트 반영은 `scripts/add-teacher-class-headers.mjs`(멱등, A~I 순서가 다르면 수정 없이 중단). **배포 전에 사람이 실행한다.** 헤더가 없을 때 읽으면 빈 값(칩 없음)으로 처리되고, 저장은 J·K를 건드리지 않으며 반 배정을 보내면 409로 거절한다(`homeroomColumnsReady`).

### Attendance 시트
| 컬럼 | 타입 | 설명 |
|------|------|------|
| Date | string | `YYYY-MM-DD` |
| Session | string | `오전` \| `오후` |
| Grade | string | 학년 |
| Class | string | 반 |
| StudentID | string | Students.ID 참조 |
| Name | string | 이름 |
| Status | string | `출석` (고정값, 레코드 없으면 결석으로 간주) |
| Timestamp | string | 변경 시각 |
| ect | string | 기타 비고(자유 텍스트, 예: `타교회 선교(OO목사님 확인)`) — `student`/`teacher` 구분과 무관한 별개 컬럼. 실제 운영 시트 헤더가 소문자 `ect` (코드는 이 컬럼을 이름으로 읽지 않으므로 영향 없음) |
| Type | string | `student` \| `teacher` — 실제 운영 시트에는 존재하지 않아 Phase 3에서 신규 추가할 컬럼 |

### SermonNotes 시트
말씀노트 작성 기록. 행이 있으면 작성, 없으면 미작성(Attendance와 같은 규칙). 해제·학생 삭제 시 행을 지우지 않고 첫 칸에 `해제`만 남겨 비운다(`retireRowsWhere`) — 행 번호가 밀리면 동시에 해제한 다른 반의 행이 지워지기 때문이다.
실시트 반영은 `scripts/add-sermon-notes-sheet.mjs`. **탭이 없으면 학생 삭제가 실패하므로 배포 전에 만들어야 한다.**

| 컬럼 | 타입 | 설명 |
|------|------|------|
| Date | string | `YYYY-MM-DD` (일요일, 예외로 매년 12/25). 평일 12/25는 기록만 하고 집계에서 뺀다 |
| Session | string | `오전` \| `오후` |
| Grade | string | 학년 |
| Class | string | 반 |
| StudentID | string | Students.ID 참조 |
| Name | string | 이름 |
| Timestamp | string | 저장 시각 |

- 대상은 학생만 — 교사·새친구(학년 `새친구`, 반 없음)는 제외 (`isNoteTarget`)
- 시트에 원자적 쓰기가 없어 동시 저장 시 중복 행이 생길 수 있다 → **집계는 날짜 Set으로 1회만 세고, 해제는 그 학생·그날 행을 모두 `해제` 처리한다**
- 기간은 1기 1~4월 / 2기 5~8월 / 3기 9~12월, 분모는 그 기간 전체 일요일 수(고정), 시상 기준은 12회

### 장결 규칙
- **장결이 아니거나, 예배일이 지정일보다 앞이거나, 그날 출석했으면 대상이다**(`isCounted`, `src/lib/absence.ts`). 메인·출석현황·1년 통계·말씀노트 체크가 이 규칙으로 인원을 센다.
- 생일자·`/members` 명단은 지정일과 관계없이 지금 장결이면 뺀다. 출석현황 기간 명단은 기간 마지막 날까지 지정된 장결자를 뺀다.
- 말씀노트 시상은 기수가 끝나기 전에 지정된 학생을 빼되 12회 이상이면 남긴다.
- 지정일은 서버가 가장 최근 예배일로 정하고, 이미 장결이면 바꾸지 않는다.
- 후보는 올해 예배가 있던 주일 12번을 연속으로 결석한 학생이다. 오늘과 평일 성탄절은 세지 않고, 자동으로 지정하지 않는다.
- 교적부·교적부 엑셀·교사 현황은 장결 지정과 관계없다. 출석등급의 `장결`은 출석률로 정하는 다른 값이다.

### 출석 상태 처리 규칙
- Attendance 시트에 해당 날짜 + StudentID 레코드가 **존재하면** → 출석
- 레코드가 **없으면** → 결석 (별도 저장 없음)
- 출석 처리: Attendance 시트에 행 추가
- 결석 처리(출석 취소): 해당 행 삭제

## TypeScript 타입 정의

```typescript
type Session = '오전' | '오후';
type MemberType = 'student' | 'teacher';

interface Student {
  id: string;           // "2025-1-2-001"
  session: Session;
  grade: string;
  class: string;
  name: string;
  phone: string;
  parentPhone: string;
  address: string;
  birthdate: string;
  school: string;
  teacher: string;
  notes: string;
  attendanceRate: string;
  baptism: string;
  gender: string;
  absentSince?: string; // 장결지정일. 빈 값이면 장결 아님
}

interface Teacher {
  id: string;
  session: Session;
  team: string;
  name: string;
  phone: string;
  address: string;
  birthdate: string;
  notes: string;
  lunarBirthdate: boolean; // true면 birthdate가 음력 — 생일자 조회 시 해당 연도 양력으로 환산
  homeroomClass: string;   // 담당 반 번호, 빈 값 = 미배정 (Teachers.Class)
  homeroomRole: HomeroomRole; // Teachers.Role
}

type HomeroomRole = '' | '담임' | '부담임';

interface AttendanceRecord {
  date: string;
  session: Session;
  grade: string;
  class: string;
  studentId: string;
  name: string;
  status: '출석';
  timestamp: string;
  note: string;
  type: MemberType;
}
```

## 화면 구성 (10개 페이지)

| 경로 | 파일 | 설명 |
|------|------|------|
| `/` | `app/page.tsx` | 출석체크 메인. 일요일과 12/25 당일에만 체크할 수 있고, 켜 둔 화면은 복귀할 때와 1분마다 날짜를 다시 확인한다 (카드 UI, 세션 필터, 요약 통계, 반 머리 담임·부담임 칩, 새친구 섹션 담당 칩). **터치 기기 전용 이름 검색** — 요약바 아래 `이름 검색` 바(스크롤하면 오른쪽 아래 떠 있는 버튼)를 누르면 전체 화면 오버레이가 열린다. 초성·섞은 입력·공백 무시로 세션 전체(필터 무관)에서 찾고(장결자는 명단에 없고 여기서만 나온다. 학생도 보는 화면이라 장결 표시는 하지 않는다), 줄을 탭하면 출석 토글 → 검색어 비움·포커스 유지로 연속 체크, 방금 체크 목록·5초 실행 취소 알림, `미출석만` 토글. 기기 뒤로가기로 닫힘. PC(마우스)는 Ctrl+F를 쓰므로 표시하지 않는다 |
| `/history` | `app/history/page.tsx` | 출석 현황 (학년/반/팀별 그룹핑). **기준일 + 기간 길이**로 1주(기본) 또는 여러 주를 조회 — 기간 모드에서는 주당 평균 인원으로 집계하고 주차별 추이 차트·개근/부분 출석/결석 배지가 추가됨. 차트의 각 행과 배지를 누르면 해당 인원 명단 모달. 평일 성탄절(12/25)은 하루 조회만 되고(기간 1주로 잠김) 기간 집계에서는 빠진다. 예배 줄 오른쪽 `선생님 포함` 체크박스(기본 체크, 기억하지 않음)를 풀면 요약·추이 차트·배지와 명단에서 교사가 빠지고 선생님 카드가 사라진다 — 학생 기록이 없는 주(선생님만 기록된 주)는 예배 주 수에서도 빠진다. 1/1~첫 주일 전에는 볼 예배일이 없어 안내만 나온다 |
| `/members` | `app/members/page.tsx` | 교적 관리 — 관리자 전용 (학생/교사 정보 추가·수정·삭제 + 특정 날짜 출석 상태 수정 + 장결 지정·해제). 명단에 장결자는 없다. 장결자와 같은 이름을 등록하면 저장 전에 알린다. 반 머리 담임·부담임 칩·새친구 섹션 담당 칩은 메인과 같다 |
| `/absentees` | `app/absentees/page.tsx` | 장결자 관리 — 관리자(admin) 게이트. `/members`의 `장결자` 버튼으로 진입. 맨 위에 다시 출석한 학생 알림(1명은 한 문장, 4명부터 접기), 아래에 `장결자 n명`·`장결 후보 n명` 탭(스크롤해도 위에 고정). `lg` 이상은 표(비고만 왼쪽, 나머지 가운데 정렬), 그보다 좁으면 목록. 지정·해제는 확인 창을 거치고, 반이 없는 1~3학년은 반을 골라야 해제된다. 체크 칸으로 여러 명을 골라 한 번에 지정·해제(선택 막대는 PC 탭 아래, 휴대폰·태블릿 화면 아래). 반이 없는 학생은 일괄 해제에서 빠진다. 이름을 누르면 `/members`와 같은 학생 수정 팝업 |
| `/birthday` | `app/birthday/page.tsx` | 생일자 조회 (장결자 제외) |
| `/registry` | `app/registry/page.local.tsx` | **개발 서버 전용(운영 404)**. 교적부 — 교역자용(registry) 게이트 뒤 열람 전용 학생 명단 데이터 그리드 (TanStack Table: 세션/학년 탭 필터·이름 검색·컬럼 정렬, sticky 헤더/좌측 열, 반별 담임·부담임 칩(교사 반 배정)·새친구 탭 `새친구반` 담당 칩, 출석률(1년기준) 뒤 `출석등급` 컬럼 — 상·중·하·장결, 새친구는 `새친구`) |
| `/teachers` | `app/teachers/page.local.tsx` | **개발 서버 전용(운영 404)**. 교사 현황 — 관리자(admin) 전용 교사 명단 데이터 그리드 (교적부의 교사판: 세션/팀 탭 필터·이름 검색·정렬·sticky, 컬럼 번호·이름·팀·연락처·생년월일·주소·출석률(1년기준)·비고). `/members`에서 "교사 현황" 버튼(개발 서버에서만 보임)으로 진입 |
| `/guide` | `app/guide/page.tsx` | 사용 안내 — 교사용(session) 게이트. 출석 체크(학생)·출석 확인(교사)·이름 검색(터치 기기 전용 안내)·출석현황·생일자·말씀노트 체크·학생 관리(등록·고치기·지난 출석·지우기·장결자 관리·교사 현황(개발 서버에서만)·말씀노트 시상 명단)·자주 묻는 것을 휴대폰 캡처와 함께 안내 (교적부는 제외). 단계가 51개라 **절을 모두 접은 채 시작**하고, 맨 위 대상별 카드(학생용·교사용·총무팀용 — 이름 검색 절은 어느 카드에도 없음)·상단 고정 칩 줄(PC는 왼쪽 목차)·주소 앵커로 필요한 절만 펼친다. 절·작은 주제 머리의 공유 버튼으로 그 항목 링크(`/guide#id`)를 공유 시트(카톡 등)나 복사로 보내고, 이동하거나 펼치면 주소창 #도 바뀐다. 카톡 미리보기는 사용 안내 전용 제목·설명(항목별 카드는 불가 — #은 서버로 안 옴). 캡처는 받는 동안 스켈레톤. 메인 화면의 PC 헤더 `사용 안내` 버튼(768px 미만은 `?` 아이콘만)·모바일 메뉴 맨 아래 항목으로 진입. 캡처는 저장소 루트 `guide/`에서 가짜 데이터로 만들어 `public/guide/`에 복사한 완성본만 사용(이름 검색 캡처 25~29는 터치 기기로 촬영) |
| `/notes/c/[token]` | `app/notes/c/[token]/page.tsx` | 말씀노트 체크 — 인증 없음(반별 비밀 토큰 링크, QR로 진입), `noindex`. 상단 고정 영역(반·진행 막대·날짜 칩) + 세로 명단. 기본 날짜는 최근 일요일이고 **지금 기수**의 지난 일요일을 가로 스크롤 칩으로 고른다(새 기수 시작 후 21일 동안은 지난 기수 날짜도 표시, 서버 검증과 같은 함수). 그날 결석한 학생은 흐리게 `결석` 표시(체크는 가능). 카드 토글은 Optimistic + 롤백, 30초 polling |
| (없는 주소) | `app/not-found.tsx` | 404 — 게이트 없음. 길 잃은 양 그림 + `출석 화면`(`/`)·`사용 안내`(`/guide`) 버튼. 운영의 `/registry`·`/teachers`도 이 화면. 모바일 한 단, `lg`(1024px) 이상 그림·글 두 단 |
| (오류) | `app/error.tsx` · `app/global-error.tsx` | 화면을 그리다 예외가 나면 잠든 양 그림 + `다시 시도`(`unstable_retry`)·`출석 화면` 버튼. 오류 메시지는 화면에 쓰지 않고(서버 오류의 추적용 digest만 작게, 메시지는 브라우저 콘솔에만), `출석 화면`은 `<a>` 전체 새로 고침. 레이아웃까지 깨지면 global-error(자체 `<html>`, 글꼴은 시스템 글꼴) |
| `/notes/summary` | `app/notes/summary/page.tsx` | 말씀노트 시상 — 관리자(admin) 게이트. `/members`의 `말씀노트` 버튼으로 진입. 기간 드롭다운(올해 3개)·점수판·세션 탭·횟수순 카드 행 + `시상 기준 12회` 구분선. `시상 명단 복사`는 세션 탭 안의 12회 이상만 탭 구분 텍스트로 복사(성공 표시 2초). 기준선 아래는 20명씩 `더 보기`(기간·탭을 바꾸면 처음으로). 점수판은 RollingNumber + 로딩 스켈레톤, 세션 탭은 요청 없이 거르기만 해 스켈레톤 대신 목록 rise-in. 모바일 행은 두 줄 격자(sm 이상 한 줄). 표·컬럼 정렬 없음(순서 고정) |

### 관리자 모드 진입 플로우
1. 메인 화면에 "학생 관리" 버튼 존재
2. 클릭 시 비밀번호 입력 모달 표시
3. `POST /api/auth` 로 비밀번호 검증 — 성공하면 서버가 `auth_admin` 쿠키를 심는다
4. `sessionStorage`에 통과 표시를 두고 `/members` 진입 (30분 미사용 시 자동 로그아웃)

### `/members` 화면 기능 범위 (레거시 GAS `students.html` 1:1 대응)
- 학생/교사 정보 추가·수정·삭제 (`/api/students`, `/api/teachers` 풀 CRUD)
- 특정 학생/교사의 특정 날짜 출석 상태 수정 — `/api/attendance` 토글을 그대로 재사용(레거시의 `markAttendance`/`cancelAttendance`가 학생·교사 모두에 대해 관리자 화면에서도 호출됐던 것과 동일한 동작)

## 반응형 웹 설계

### 기기 우선순위
- **모바일 우선(Mobile First)**: 교사/스태프가 주일 예배 중 스마트폰으로 출석 체크하는 것이 주요 사용 시나리오
- **보조 기기**: 태블릿 또는 데스크탑 (관리자의 교적 관리)

### 브레이크포인트 (Tailwind 기본값 사용)
| 접두사 | 최소 너비 | 주요 적용 |
|--------|-----------|-----------|
| (기본) | 0px~      | 모바일 1열 레이아웃 |
| `sm`   | 640px~    | 카드 2열 |
| `md`   | 768px~    | 카드 3열, 사이드 여백 추가 |
| `lg`   | 1024px~   | 카드 4열, 테이블 전체 컬럼 표시 |

### 페이지별 반응형 동작
- **출석체크 메인 (`/`)**: MemberCard 그리드 — 모바일 1열 → sm 2열 → md 3열 → lg 4열
- **출석 현황 (`/history`)**: 학년/반 그룹 헤더 고정, 모바일에서 가로 스크롤 없이 세로 스택
- **교적 관리 (`/members`)**: 카드/필 그리드(`/`·`/history`와 동일한 티켓 스타일) — 단일 레이아웃이 `flex-wrap`으로 데스크탑/모바일 모두 자연스럽게 줄바꿈, 별도의 `<table>` 뷰는 두지 않음
- **생일자 조회 (`/birthday`)**: 모바일/데스크탑 모두 단순 리스트

### 터치 인터랙션
- MemberCard 탭 영역 최소 높이 44px (iOS/Android 권장 터치 타겟)
- 출석 토글은 카드 전체 영역이 탭 가능해야 함
- 메인 이름 검색은 화면 폭이 아니라 **입력 방식**으로 나눈다 — Tailwind `pointer-coarse:`(= `@media (pointer: coarse)`)일 때만 열기 바·떠 있는 버튼을 보인다(iPad 가로 포함, 마우스 기기 제외)

## API 엔드포인트 설계

```
# 모든 데이터 API는 서버 인증(쿠키 + X-Auth-Tab)을 거친다 — 실패하면 401. role은 "인증 구조" 참고. /api/notes/class만 예외

GET  /api/roster?session=오전                        → 세션별 학생·교사 명단 조회 (출석체크·출석현황 전용)
                                                       학생 { id, session, grade, class, name, absentSince }(장결자 포함 — 화면이 거른다), 교사 { id, session, team, name, homeroomClass, homeroomRole }만 — 연락처·주소·생년월일 없음
GET  /api/registry?session=오전                      → 교적부 명단 — 학생 전체 필드 + 담임 표시용 교사 (개발 서버 전용, route.local.ts)

GET  /api/attendance?date=YYYY-MM-DD&session=오전   → 출석 학생 ID 목록(studentIds) 조회
POST /api/attendance                                 → 출석 상태 변경 (토글)
GET  /api/attendance/range?from=&to=                 → 기간 출석 조회 → { dates: { "YYYY-MM-DD": [id...] } }
                                                       (출석 현황의 기간 모드 전용. session 파라미터 없음 —
                                                        세션 좁히기는 화면이 roster로 한다. 시트 1회 읽기로
                                                        범위 전체를 반환하며 주별 N회 호출은 금지)

GET  /api/students?session=오전                      → 학생 목록 조회
POST /api/students                                   → 신규 학생 등록. 두 세션에 같은 이름의 장결자가 있으면 409 + sameName[{ session, grade, class }], `allowSameName: true`면 등록
PUT  /api/students/[id]                              → 학생 정보 수정 (장결지정일은 바꾸지 않는다)
PUT  /api/students/[id]/absence { absent, class? }   → 장결 지정·해제 → { absentSince, class }. 반이 없는 1~3학년을 반 없이 해제하면 400, `장결지정일` 머리글이 없으면 409
GET  /api/absences?session=오전                      → 장결자·후보 집계 { serviceWeeks, stats: { [id]: { lastDate, missedWeeks, attendedSince, recent } }, candidateIds } — 이름·연락처 없음
PUT  /api/absences { ids, absent }                   → 여러 명 장결 지정·해제를 시트 쓰기 1번으로 → { updated, skipped, notFound }. 이미 장결이면 지정일 유지, 반이 없는 1~3학년 해제는 skipped. ids는 1~500개(아니면 400), `장결지정일` 머리글이 없으면 409
DELETE /api/students/[id]                            → 학생 삭제

GET  /api/teachers?session=오전                      → 교사 목록 조회
POST /api/teachers                                   → 신규 교사 등록 (반 배정 포함 — 아래 PUT과 같은 규칙)
PUT  /api/teachers/[id]                              → 교사 정보 수정. 학년교사 팀이 아니거나 반이 비면 반 배정을 비워 저장. 반이 1~2자리 숫자가 아니거나 역할이 비거나 허용 밖이면 400(시트 접근 전). Teachers J·K 헤더가 `Class`·`Role`이 아니면 9칸만 쓰고(J·K 미변경), 그 상태에서 반 배정을 보내면 409
DELETE /api/teachers/[id]                            → 교사 삭제

GET  /api/birthdays?session=오전                     → 세션별 학생 { id, grade, class, name, birthMonthDay }·교사 { id, name, birthMonthDay, lunarBirthdate } (birthMonthDay는 MM-DD — 생년·연락처·주소 없음. 월별 필터링·그룹핑은 클라이언트의 groupBirthdaysByMonth가 담당)

GET  /api/stats?session=오전                         → 최근 1년 학년별·교사별 출석률 통계 (주일 기록만)
GET  /api/stats/member?id=&session=오전              → 개인(학생/교사) 최근 3개월·1년 출석일수/예배일수 (주일 기록만)
GET  /api/stats/rates                                → { total1y, rates, firstHalf, secondHalf }
                                                       (개발 서버 전용 — route.local.ts라 운영 빌드에 없음)
                                                       (교적부·교사 현황의 "출석률(1년기준)" + 교적부의
                                                        "상반기/하반기" 컬럼용. 세션 무관, Attendance 1회
                                                        읽기로 세 집계를 한 번에 계산. 분모는 서로 달라서
                                                        1년은 실제 기록이 있는 날 수, 반기는 일요일 수다)

GET  /api/notes/class?token=&date=YYYY-MM-DD         → 토큰이 가리키는 반 명단 { session, grade, class, students: [{ id, name, written, present }] }
                                                       (시트 3개 탭을 readSheets 요청 1번으로 읽음. 잘못된 토큰 404, 잘못된 날짜 400)
POST /api/notes/class { token, date, studentId, status } → 말씀노트 작성/미작성 저장 (멱등. 다른 반 학생 403)
GET  /api/notes/summary?period=2026-3                → 기간 집계 { sundays, students: [{ id, session, grade, class, name, phone, count }] } (횟수순)

GET  /api/summary?date=YYYY-MM-DD&session=오전       → 요약 통계 (현재 미사용 — roster+attendance로 클라이언트에서 직접 계산, 엔드포인트는 보류 상태로 유지)
POST /api/auth { password, role, tab }               → role별(session/registry/admin) 비밀번호 검증 → 성공 시 role 쿠키 발급. 틀리면 1초 지연, 15분 10회 실패 시 429
GET  /api/auth?role=                                 → 로그인 유지 확인·쿠키 갱신 (204 / 401)
DELETE /api/auth?role=                               → 로그아웃 — role 쿠키 삭제
```

## 프로젝트 폴더 구조

```
src/
├── app/
│   ├── page.tsx                        ✅ 출석체크 메인 (헤더 `사용 안내` 버튼·모바일 메뉴 항목 → /guide). 교적부 버튼·메뉴 항목은 개발 서버에서만
│   ├── guide/page.tsx                  ✅ 사용 안내 — session 게이트(통과 전 본문 렌더 안 함). 본문·FAQ는 이 파일에 직접, 캡처는 public/guide/. 절은 모두 접힌 채 시작 — 대상별 카드·고정 내비·주소 앵커(#id)가 펼침 상태(Set)를 바꾸고 렌더 후 스크롤. 이동(goTo)·머리 버튼으로 펼칠 때 `history.replaceState`로 주소창 #도 갱신(접을 때는 그대로). `교사 현황 보기` 작은 주제·목차 항목·총무팀 카드 문구는 개발 서버에서만(운영에서 그 주소 `#members-teachers`는 `RETIRED_IDS`로 학생 관리 절을 연다)
│   ├── guide/layout.tsx                ✅ /guide 링크 미리보기 metadata(페이지가 클라이언트라 여기서). openGraph는 얕게 합쳐져 루트 값을 통째로 덮으므로 이미지·사이트명도 다시 적음
│   ├── history/page.tsx                ✅ 출석 현황 (1주 기본 / 기간 모드 — weeks=1이 곧 1주 모드라 렌더 경로는 하나)
│   ├── members/page.tsx                ✅ 교적 관리 (관리자) — Google Sheets 실연동, 비밀번호 게이트. 교사 현황 버튼은 개발 서버에서만
│   ├── absentees/page.tsx              ✅ 장결자 관리 — admin 게이트. 인증 전에는 AbsenteeBoard를 마운트하지 않는다
│   ├── birthday/page.tsx               ✅ 생일자 조회
│   ├── registry/page.local.tsx         ✅ **개발 서버 전용** 교적부 (열람 전용 학생 명단 그리드) — **registry 게이트**(교역자·부장집사 전용, 공개 3화면과 다른 비밀번호)
│   ├── teachers/page.local.tsx         ✅ **개발 서버 전용** 교사 현황 (관리자 열람 전용 교사 명단 그리드) — admin 게이트
│   ├── notes/
│   │   ├── c/[token]/page.tsx          ✅ 말씀노트 체크 — 인증 없음(토큰 링크). noindex 때문에 서버 컴포넌트, 본체는 ClassNotesScreen
│   │   └── summary/page.tsx            ✅ 말씀노트 시상 — admin 게이트. 인증 전에는 NotesSummaryList를 마운트하지 않아 데이터 훅도 돌지 않는다
│   ├── providers.tsx                   ✅ React Query QueryClientProvider + 전역 ScrollToTopButton
│   ├── layout.tsx                      ✅ 루트 레이아웃
│   ├── not-found.tsx                   ✅ 404 화면(서버 컴포넌트) — ErrorScreen mood="lost". 탭 제목은 `metadata` 내보내기(`<title>` 요소는 운영 빌드에서 루트 제목에 밀림)
│   ├── error.tsx                       ✅ 렌더 오류 화면(클라이언트) — ErrorScreen mood="asleep", `unstable_retry`로 다시 그림. 메시지는 화면에 쓰지 않고 digest만(`errorId`), 콘솔에 `console.error`. `출석 화면`은 `<a href="/">` — next/link는 같은 주소(/)에서 난 오류면 경계가 풀리지 않음
│   ├── global-error.tsx                ✅ 루트 레이아웃 오류 화면 — 자체 `<html>`·`<body>`·`<title>`, globals.css import. next/font가 없어 시스템 글꼴, 홈 링크는 `<a>`(전체 새로 고침)
│   ├── template.tsx                    ✅ 페이지 전환 크로스페이드 (라우트 이동마다 리마운트). **opacity만 사용** — transform을 쓰면 이 래퍼가 containing block이 되어 내부 position:fixed(모달·플로팅 바)가 깨짐
│   ├── globals.css                     ✅ 전역 스타일 — 색 토큰(paper/ink/stamp/teal/gold/celebrate) + @keyframes(rise-in, shake, pop-from-anchor 등)
│   ├── icon.tsx / apple-icon.tsx       ✅ Next.js 파일 기반 아이콘(파비콘/애플 터치 아이콘)
│   └── api/
│       ├── attendance/
│       │   ├── route.ts                ✅ 출석 조회(GET) / 토글(POST)
│       │   └── range/route.ts          ✅ 기간 출석 조회(GET) — 시트 1회 읽기로 날짜→ID 맵 반환
│       ├── roster/route.ts             ✅ 세션별 학생·교사 명단 조회(GET) — 출석에 필요한 필드만
│       ├── registry/route.local.ts     ✅ **개발 서버 전용** 교적부 명단(GET) — 학생 전체 필드, registry 인증
│       ├── notes/
│       │   ├── class/route.ts          ✅ 토큰 API(GET/POST) — 서버가 반 범위·날짜를 강제, 이름 외 개인정보 없음
│       │   └── summary/route.ts        ✅ 기간 집계(GET) — 날짜 Set으로 인당 하루 1회, 분모는 기간 전체 일요일 수
│       ├── birthdays/route.ts          ✅ 월별 생일자 조회(GET)
│       ├── summary/route.ts            ✅ 요약 통계(GET) — 미사용 보류
│       ├── stats/
│       │   ├── route.ts                ✅ 1년 출석 통계(GET) — 학년별·교사별 집계
│       │   ├── member/route.ts         ✅ 개인 출석 통계(GET) — 최근 3개월/1년 (학생·교사 폼)
│       │   └── rates/route.local.ts    ✅ **개발 서버 전용** 전 인원 출석 집계 일괄 계산(GET) — 1년 출석률(id→%) + 올해 상/하반기 출석 횟수. 분자는 셋 다 같은 규칙(하루 1회, 날짜 Set)이지만 **분모가 다르다** — 1년은 실제 예배일 수, 반기는 countSundays()로 센 일요일 수(고정). 집계 함수는 `src/lib/attendance-count.ts`
│       ├── students/
│       │   ├── route.ts                ✅ 학생 목록 조회(GET) / 신규 등록(POST)
│       │   ├── [id]/route.ts           ✅ 학생 수정(PUT) / 삭제(DELETE)
│       │   └── [id]/absence/route.ts   ✅ 장결 지정·해제(PUT)
│       ├── absences/route.ts           ✅ 장결자·후보 집계(GET) / 여러 명 지정·해제(PUT)
│       ├── teachers/
│       │   ├── route.ts                ✅ 교사 목록 조회(GET) / 신규 등록(POST)
│       │   └── [id]/route.ts           ✅ 교사 수정(PUT) / 삭제(DELETE)
│       └── auth/route.ts               ✅ 비밀번호 검증·쿠키 발급(POST, 시도 제한) / 유지 확인(GET) / 로그아웃(DELETE)
├── components/
│   ├── absentees/                      # 장결자 관리 전용(AbsenceDialog는 StudentForm도 사용)
│   │   ├── AbsenteeBoard.tsx           ✅ 화면 본문 — 탭·표·목록·체크 칸과 선택 막대·학생 수정 팝업
│   │   ├── BulkAbsenceDialog.tsx       ✅ 여러 명 지정·해제 확인 창 — 이름 8명까지(펼치기), 반 없는 학생은 빼고 해제
│   │   ├── ReturnedNotice.tsx          ✅ 다시 출석한 학생 알림
│   │   └── AbsenceDialog.tsx           ✅ 지정·해제 확인 창 — 실패 이유를 창 안에 보여 주고, 저장 중에는 닫지 않는다
│   ├── layout/
│   │   ├── Header.tsx                  ✅ 세션(오전/오후) 선택 + 날짜 표시 (mobileMenu prop 전달 시 모바일 2줄 배치). 버튼 영역은 lg에서 `shrink-0` — 날짜 영역과 함께 줄어 버튼이 넘치지 않게(/ · /members 공용)
│   │   └── MobileNavMenu.tsx           ✅ 모바일 햄버거 내비 — 햄버거↔X 모핑 버튼 + 버튼에서 펼쳐지는 팝오버(portal)
│   ├── attendance/
│   │   ├── MemberCard.tsx              ✅ 출석 카드 (학생/교사 공통)
│   │   ├── FilterChips.tsx             ✅ 학년·반·팀·새친구 필터
│   │   ├── GradeSection.tsx            ✅ 학년별 그룹 (메인 전용) — 반 머리 담임·부담임 칩, 새친구 섹션 머리 담당 칩
│   │   ├── HomeroomChips.tsx           ✅ 담임(채움)·부담임(테두리)·`부담임 없음`(점선) 칩(둘 다 없으면 없음) + 새친구 `담당` 칩(gold) — 메인·`/members` 공용
│   │   ├── GradeSectionSkeleton.tsx    ✅ GradeSection/RosterSection 로딩 스켈레톤 (/ · /members 공용)
│   │   ├── SummaryBar.tsx              ✅ 전체/출석/결석/출석률 (잉크색 점수판, 숫자는 RollingNumber) + caption(예: "4주 평균")
│   │   ├── FloatingSummaryBar.tsx      ✅ 본문 SummaryBar가 화면 밖으로 나가면 상단에 미끄러져 나타나는 플로팅 요약 바 (caption도 함께 표시)
│   │   ├── SearchLauncher.tsx          ✅ 메인 이름 검색 열기 바 (요약바와 필터칩 사이, `pointer-coarse:` 전용)
│   │   ├── SearchFab.tsx               ✅ 떠 있는 이름 검색 버튼 — 열기 바가 화면 위로 사라졌을 때만, 공통 `맨 위로` 버튼 위에 쌓임
│   │   ├── SearchOverlay.tsx           ✅ 이름 검색 전체 화면 오버레이 — **항상 마운트**, 닫힘은 clip-path + `pointer-events:none` + `inert` + 닫힘 끝 `visibility:hidden`. `open(from)`이 같은 탭 처리 안에서 inert를 풀고 입력칸에 포커스(iOS 키보드 조건). 열 때 같은 주소로 `pushState`, `popstate`면 닫힘, `←`는 `history.back()`. 움직임은 `globals.css`의 `.search-overlay` 규칙(동작 줄이기면 0). 출석 상태는 `useAttendance`의 `attendedIds`·`toggle`만 쓴다
│   │   └── UndoToast.tsx               ✅ 이름 검색 실행 취소 알림 (5초, 남은 시간 막대). `visualViewport`로 키보드 바로 위에 띄움
│   ├── history/
│   │   ├── ServiceDateSelector.tsx     ✅ 조회 구간 선택 — 기준일(=종료일) + 기간 길이(1/2/4/8/13주·올해 전체·직접 지정). 날짜는 `dateOptions`(일요일 + 평일 12/25), 기간은 `sundayOptions`(일요일)를 쓰고, 평일 12/25를 고르면 기간을 1주로 잠근다
│   │   ├── AttendanceListModal.tsx     ✅ 명단 모달 — 제목 고정 + 본문만 스크롤. 1주: 출석/결석 칩 · 기간: 개인별 n/N회 + RateBar. MemberItem.type이 채워져 학생·교사가 섞이면 sticky 머리글로 나눠 표시
│   │   ├── GroupAttendanceChart.tsx    ✅ 그룹별 출석 차트 (attendCounts + weeks — 기간 모드는 주당 평균 인원). 클릭은 막대가 아니라 **행 전체를 덮은 HTML 버튼**이 받는다(막대는 값에 비례해 타깃이 좁아짐) — 그래서 recharts 툴팁은 없음
│   │   ├── GroupAttendanceChartSkeleton.tsx ✅ 출석 차트 로딩 스켈레톤
│   │   ├── WeeklyTrendChart.tsx        ✅ 주차별 출석 추이 (면적+평균선, 클릭 시 그 주 1주 모드로 이동) — 기간 모드 전용. x축 첫 눈금에만 달력 아이콘(DateTick)
│   │   ├── WeeklyTrendChartSkeleton.tsx ✅ 주차별 추이 로딩 스켈레톤 (실제 차트와 높이 동일 — 데이터 도착 시 밀리지 않게)
│   │   └── AttendanceHighlights.tsx    ✅ 개근/부분 출석/결석 인원 칩 → AttendanceListModal 재사용 — 기간 모드 전용. 세 칩의 합 = 명단 인원
│   ├── guide/                          # 사용 안내(/guide) 전용
│   │   ├── GuideSection.tsx            ✅ 접히는 절·작은 주제(GuideSubSection) — 머리가 버튼(`aria-expanded`), 접힌 동안 본문·캡처를 그리지 않음. 펼침 상태는 GuideOpenContext(페이지가 관리). 머리 오른쪽에 공유 버튼(펼침 버튼의 형제 — 눌러도 펼침 불변), 절 제목을 컨텍스트로 내려 작은 주제 문구에 `절 · 주제`로 씀
│   │   ├── GuideShareButton.tsx        ✅ 항목 링크 공유 — `navigator.share({ text })`(닫기 AbortError 무시) / 없으면 클립보드 + "링크 복사됨" 2초. 문구는 📖 머리말·✅ 제목·절 설명(작은 주제는 없음)·빈 줄·🔒 `교사 비밀번호로 들어가요`·👉 `/guide#id`, url을 따로 넘기지 않음
│   │   ├── GuideNav.tsx                ✅ 고정 내비 — 모바일 상단 칩 줄(GuideNavBar) / lg 왼쪽 목차(GuideNavSide). 누르면 펼치고 부드럽게 스크롤, 현재 절 강조
│   │   ├── GuideStep.tsx               ✅ 단계(번호·제목·설명 + 완성 캡처 next/image) / GuideSteps 래퍼. 모바일 세로, md 이상 좌우. 캡처를 받는 동안 같은 크기의 휴대폰 모양 스켈레톤(`data-loading`), onLoad 후 페이드인(onError여도 스켈레톤을 끔)(onLoad 때문에 클라이언트 컴포넌트)
│   │   ├── GuideWarning.tsx            ✅ 되돌릴 수 없는 작업 앞 경고 상자
│   │   └── GuideFaq.tsx                ✅ 자주 묻는 것 — 네이티브 <details> 접기
│   ├── notes/                          # 말씀노트 전용
│   │   ├── ClassNotesScreen.tsx        ✅ 체크 화면 본체 — 상단 고정 영역 + 명단. 잘못된 토큰·날짜 없음·조회 실패·날짜 거절 안내 포함. 날짜 칩은 탭 복귀와 1분 주기로 다시 계산(자정에 유예가 끝나도 반영)하고, 선택 날짜가 바뀌면 그 칩을 칩 줄 가운데로 스크롤(칩 줄만 움직이는 `scrollTo` — `centerChip`, 처음 열 때는 움직이지 않음). 날짜 전환 중 스켈레톤은 직전 명단 인원만큼 그려 세로 위치를 지킨다
│   │   ├── NoteCheckCard.tsx           ✅ 세로 명단 한 줄 토글 카드 (56px, 결석 흐림)
│   │   └── NotesSummaryList.tsx        ✅ 시상 목록 — 기간·점수판(롤링 숫자)·세션 탭·12회 구분선·기준선 아래 더 보기(PAGE_SIZE 20)·복사
│   ├── stats/
│   │   └── YearlyStats.tsx             ✅ 1년 통계 플로팅 오버레이 (도넛 차트)
│   ├── students/
│   │   └── StudentForm.tsx             ✅ 학생 추가/수정/삭제 모달 폼 (출석 수정 포함). 세례 select는 `미선택`(빈 값)과 목록 밖 기존 값을 임시 option으로 살려 둔다 — 제어 select는 값이 목록에 없으면 빈 칸을 그리는데, 저장이 행 전체를 덮어써서 그대로 두면 기록이 지워진다. "담당 교사"는 읽기 전용 — `teachers` prop으로 학년·반 배정(새친구는 `새친구반` 팀)을 보여 주고(소속을 페이지 세션과 다르게 바꾸면 `저장 후 확인`), `teacher` 값은 열 때 값 그대로 저장
│   ├── teachers/
│   │   └── TeacherForm.tsx             ✅ 교사 추가/수정/삭제 모달 폼 (출석 수정 포함). 학년교사 팀이면 담당 반·역할 칸 — 반 목록은 `/members`가 학생 데이터로 만든 `classOptions`, 팀·소속을 바꾸면 비움. 저장 실패 시 서버가 준 이유를 alert로 알리고 팝업을 열어 둔다
│   ├── registry/
│   │   ├── RegistryTable.tsx           ✅ 교적부 통합 테이블 (TanStack Table: 세션/학년 탭·이름 검색·정렬·sticky·반별 담임·부담임 칩(`teachers` prop, 교사 반 배정)·새친구 탭 담당 칩). 상반기/하반기(출석횟수/반기 일요일 수 — 분모 고정) + 출석률(1년기준) + 출석등급(표시 출석률로 `attendanceGrade`, 학년 새친구는 `새친구`, 배지·상→중→하→장결→새친구 정렬(같은 등급은 출석률 높은 순), 출석률 응답 전·실패면 `—`·정렬 끔, 기록 0건이면 전원 장결) 컬럼. ⚠️ 출석 계산값은 accessorFn이 아니라 **행 데이터(RegistryRow)에 합쳐** 둔다 — 늦게 도착하는 값을 accessorFn으로 읽으면 TanStack 행 값 캐시에 초기 0이 박힘
│   │   ├── RegistryTableSkeleton.tsx   ✅ 교적부 로딩 스켈레톤
│   │   ├── TeacherRegistryTable.tsx    ✅ 교사 현황 통합 테이블 (교적부 교사판: 세션/팀 탭·이름 검색·정렬·sticky)
│   │   ├── TeacherRegistryTableSkeleton.tsx ✅ 교사 현황 로딩 스켈레톤
│   │   └── RateBar.tsx                 ✅ 출석률 셀 시각화 (미니 막대 + 색상 코딩: 출석등급과 같은 경계 82%↑ teal / 22%↑ gold / 이하 stamp — `attendance-grade.ts` 상수). 교적부·교사 현황·`/history` 명단 모달 공용
│   ├── ui/                             # shadcn 스타일 프리미티브 (Radix 아님 — Base UI `@base-ui/react` 기반)
│   │   ├── button.tsx / card.tsx / dialog.tsx  ✅ 기본 프리미티브
│   │   ├── chart.tsx                   ✅ recharts 래퍼 (ChartContainer / ChartTooltipContent). ⚠️ 축·그리드 셀렉터가 recharts v2 클래스명 기준이라 v3에서 매칭 안 되는 것이 남아 있음 — 새 차트 추가 시 확인
│   │   └── tooltip.tsx                 ✅ hover 툴팁 (교적부 학교명 전체 표시용, Portal 렌더라 스크롤 영역에 안 잘림)
│   └── common/
│       ├── AuthGateModal.tsx           ✅ 비밀번호 입력 모달 (admin/session/registry 공용, 오류 시 shake)
│       ├── ErrorScreen.tsx             ✅ 404·오류 화면 공용 배치(그림 카드 + 문구 + 버튼 슬롯, 모바일 한 단 / lg 두 단). 훅이 없어 서버·클라이언트 양쪽에서 import. 윗줄은 `code`(영문·숫자, 시계 글꼴)·`label`(한글, 본문 글꼴)로 나눠 받고 선택 `errorId`(digest)를 작게 표시. 버튼 클래스 `errorActionPrimary`·`errorActionSecondary`
│       ├── LostSheep.tsx               ✅ 양 캐릭터 SVG(`mood`: lost 두리번 / asleep 잠든). 색은 토큰 클래스만, `role="img"`+aria-label
│       ├── AlertDialog.tsx             ✅ 경고 알림 모달 (네이티브 alert() 대체 — 제목 + 라벨/값 상세 + 확인 버튼)
│       ├── SiteAnalytics.tsx           ✅ Vercel Analytics 래퍼 — beforeSend로 말씀노트 토큰 주소를 가린다(서버 컴포넌트인 레이아웃에서 함수를 넘길 수 없어 분리)
│       ├── PublicGate.tsx              ✅ 공개 3화면(/, /history, /birthday)·사용 안내(/guide) 교사용 게이트 래퍼 — 문구가 교사용으로 고정이라 session role 전용. /registry는 거치지 않음
│       ├── PageBackLink.tsx            ✅ 화면 왼쪽 위 돌아가기 버튼 — 휴대폰은 44px 동그란 ←, sm부터 글자 있는 알약형 (/history·/birthday·/members·/registry·/teachers 공용)
│       ├── Skeleton.tsx                ✅ 로딩 스켈레톤 프리미티브 (pulse 박스 — 각 화면 스켈레톤이 공용)
│       ├── PhoneInput.tsx              ✅ 연락처 입력칸 — 타이핑하는 대로 하이픈 삽입 (학생 폼 2칸·교사 폼 1칸 공용). 커서는 '앞쪽 숫자 개수' 기준으로 복원해 가운데를 고쳐도 끝으로 튀지 않음
│       ├── RollingNumber.tsx           ✅ 자릿수 굴러가는 숫자 (@number-flow/react 래퍼, 마운트 시 0→값 카운팅)
│       ├── LiveClock.tsx               ✅ 바늘 시계 + 날짜(children) + 시:분·초 롤링 숫자 (Header에서 사용). 12·3·6·9 숫자는 sm 이상, `dialClassName`으로 좁은 구간에서 바늘 시계만 숨김
│       ├── LoadingOverlay.tsx          ✅ 저장/삭제 처리 중 팝업 전체를 덮는 스피너 오버레이 (학생/교사 폼)
│       └── ScrollToTopButton.tsx       ✅ 전역 우측 하단 TOP 버튼 — 일정 이상 스크롤 시 노출 (providers.tsx에 마운트)
├── hooks/
│   ├── useAttendance.ts                ✅ 출석 데이터 + 30초 polling + Optimistic Update(델타 키에 날짜 포함) (토글 전용 — 기간 조회는 아래 훅)
│   ├── useAttendanceRange.ts           ✅ 기간 출석 데이터 (읽기 전용) — 진행 중인 주를 볼 때만 30초 polling
│   ├── useClassNotes.ts                ✅ 말씀노트 체크 + 30초 polling + Optimistic(요청 직렬화·델타 키에 날짜 포함). 서버가 날짜를 거절(400, NotesDateError)하면 재시도·polling 중지. 날짜 전환 중에는 keepPreviousData로 반 제목만 유지하고 명단은 화면이 가린다
│   ├── useNotesSummary.ts              ✅ 말씀노트 기간 집계 (polling 없음)
│   ├── useRoster.ts                    ✅ 학생/교사 명단 + 30초 polling
│   ├── useBirthdays.ts                 ✅ 생일자 데이터 (polling 없음)
│   ├── useStudents.ts                  ✅ 학생 CRUD·장결 지정·해제 (useQuery + useMutation). 저장 뒤 다른 화면의 명단 캐시를 지운다
│   ├── useAbsences.ts                  ✅ 장결자·후보 집계 (polling 없음)
│   ├── useTeachers.ts                  ✅ 교사 CRUD (useQuery + useMutation)
│   └── useAuthGate.ts                  ✅ 게이트 상태 (role별 sessionStorage 통과 표시) — 로그인 시 탭 열쇠 전송, 401 이벤트로 게이트 복귀, 교적부·관리자 30분 미사용 로그아웃
├── api/                                # fetch 함수 모음 (클라이언트 → Route Handler) — 말씀노트 토큰 API 외에는 apiFetch로 부른다
│   ├── http.ts                         ✅ apiFetch(X-Auth-Tab 헤더, 401이면 통과 표시 삭제 + auth:expired) / getTabKey / ROLE_FLAG_KEY
│   ├── registry.ts                     ✅ getRegistry — 교적부 명단(개발 서버 전용 API)
│   ├── attendance.ts                   ✅ getAttendance(날짜) / getAttendanceRange(기간) / toggleAttendance
│   ├── notes.ts                        ✅ getClassNotes(404면 null) / saveClassNote / getNotesSummary
│   ├── roster.ts                       ✅ getRoster — 세션별 학생·교사 명단
│   ├── birthdays.ts                    ✅ getBirthdayRoster — 생일자 조회용 세션별 명단(월·일만)
│   ├── stats.ts                        ✅ getStats(학년·교사 집계) / getMemberStats(개인) / getAttendanceRates(전 인원 %)
│   ├── students.ts                     ✅ getStudents / createStudent(같은 이름 장결자면 SameNameError) / updateStudent / deleteStudent / setStudentAbsence
│   ├── absences.ts                     ✅ getAbsences — 장결자·후보 집계 / setAbsenceMany — 여러 명 지정·해제
│   └── teachers.ts                     ✅ getTeachers / createTeacher / updateTeacher / deleteTeacher
├── lib/
│   ├── absence.ts                      ✅ 장결 규칙 — absentSinceOf(시트 행 → 지정일) / isCounted / countTargets / needsClass. import 없는 순수 함수
│   ├── absence-overview.ts             ✅ 장결자 화면 집계 — 마지막 출석일·연속 결석 주 수·후보(CANDIDATE_WEEKS 12)
│   ├── auth.ts                         ✅ 서버 인증 — 쿠키 서명·검증(HMAC + timingSafeEqual), requireRole, 쿠키 발급·삭제, role별 만료
│   ├── login-throttle.ts               ✅ 로그인 실패 IP별 횟수(서버 메모리) — 15분 10회 실패 시 15분 차단
│   ├── member-rows.ts                  ✅ 시트 행 → 화면별 명단 객체(roster·생일자·교적부) — 화면이 쓰는 필드만 담는다
│   ├── log.ts                          ✅ logApiError — 오류 이름·메시지·코드·상태만 로그(구글 오류 객체의 요청 본문을 남기지 않음)
│   ├── sheets.ts                       ✅ Google Sheets API v4 클라이언트 (readSheet / readSheets(batchGet, 여러 탭을 요청 1번으로) / readHeaderRow(1행만 — 위치 기반 쓰기 전 칸 이름 확인) / retireRowsWhere(행 번호를 유지하는 해제) / appendRow / findRowNumber / updateRow / deleteRow)
│   ├── group-members.ts                ✅ 학생·교사 그룹핑 유틸 (학년→반→이름 정렬) + MemberItem 타입(선택 필드 `type`으로 학생/교사 구분). 학년 반 SubGroup에 `homeroom { head, sub }`(담임·부담임 이름), 새친구 TopGroup에 `newFamilyTeachers`. 학생 카드 보조 문구(`secondary`)는 쓰지 않는다
│   ├── homeroom.ts                     ✅ 교사 반 배정 규칙 — gradeOfTeam(`N학년교사`→학년) / homeroomFromRow(시트 행 읽기, 칸 없음·허용 밖 값은 빈 값) / normalizeHomeroom(저장 전 정리·검증, 라우트가 400 판단) / homeroomOf·newFamilyTeachersOf(담당 교사 찾기) / homeroomLabel·newFamilyLabel(팝업·교적부 문구, 없으면 `미배정`)
│   ├── name-search.ts                  ✅ 메인 이름 검색 — matchName(초성·섞은 입력·공백 무시·입력 중간 글자) / toSearchItems(그룹 → 이름·소속 라벨) / searchMembers(앞부분 일치 → 가나다 → 메인 순서). node 검사(`scripts/verify-name-search.mjs`)에서 바로 돌도록 타입만 import
│   ├── attendance-count.ts             ✅ 출석 집계 규칙 — **주일 기록만 센다**. isSundayDate(일요일 판정, /api/stats·/api/stats/member·attendance-range도 사용) / countByMember(하루 1회, 날짜 Set) / countServiceDays(1년 분모 = 기록 있는 주일) / ratesFromCounts / statsRanges(1년·올해 반기 구간). /api/stats/rates와 교적부 엑셀 스크립트 공용이라 **다른 파일을 import하지 않는다**(Node가 바로 읽음)
│   ├── attendance-grade.ts             ✅ 출석등급 — GRADE_HIGH(82)·GRADE_MID(22) 경계 상수 / attendanceGrade(출석률 정수 % → 상·중·하·장결) / GRADE_RANK(정렬 순위표, 새친구 최하위). 교적부 컬럼·RateBar 색이 함께 쓴다
│   ├── attendance-range.ts             ✅ 기간 조회 유틸 — resolveRange(기준일+기간→구간, 올해 밖으로 안 나감, 평일 12/25는 하루) / buildRangeStats(집계, 주일만)
│   ├── date.ts                         ✅ 한국 시간 기준 날짜 유틸 (formatDateLabel 전체 표기 / formatDateLabelShort 연도 생략 — 폭이 빠듯한 조회 컨트롤 전용 / countSundays 구간의 일요일 수 / mostRecentServiceDate 체크할 예배일(일요일·12/25) / serviceDatesThisYear 조회·수정용 예배일 목록 / sundaysThisYear 기간 계산용 일요일 목록). 검사는 `scripts/verify-service-dates.mjs`(실시트 미접속)
│   ├── analytics.ts                    ✅ redactNoteToken — 분석 전송 주소에서 말씀노트 토큰 가리기
│   ├── notes-period.ts                 ✅ 말씀노트 기간 — 키(2026-3) ↔ 날짜 구간, 올해 기간 목록, checkableSundays(체크 가능 일요일 — 화면·서버 공용, import 없는 순수 함수)
│   ├── notes-token.ts                  ✅ 반별 토큰 생성·해석(HMAC + timingSafeEqual), isNoteTarget(새친구 제외)
│   ├── birthdays.ts                    ✅ 생일 계산 유틸
│   ├── lunar.ts                        ✅ 음력→해당 연도 양력 변환 (korean-lunar-calendar) — 교사 Lunar 생일자 처리
│   ├── phone.ts                        ✅ 연락처 하이픈 표기 — formatPhoneInput(타이핑 중) / formatPhoneDisplay(표시) / splitPhones(복수 번호 분리). **번호로 보일 때만** 손댄다 — 관계 표기·`휴대폰없음` 같은 값은 원본 유지
│   └── utils.ts                        ✅ Tailwind clsx + tailwind-merge 유틸 (cn — 뒤 클래스가 앞 클래스를 덮어씀)
└── types/
    └── index.ts                        ✅ 전역 타입 정의 (Session / MemberType / Student / Teacher / HomeroomRole / RosterStudent·RosterTeacher(출석용 좁은 타입) / BirthdayStudent·BirthdayTeacher / AttendanceRecord)

public/guide/*.png                      ✅ 사용 안내 완성 캡처(배포됨) — guide/output/과 같은 파일. 직접 고치지 말고 guide/에서 다시 만든다

tests/e2e/                              ✅ Playwright — notes.spec.ts(롤백·잘못된 토큰) · christmas.spec.ts(12/25 앞뒤 체크 가능 여부·켜 둔 화면 날짜 갱신·`/history` 하루 조회·`/members` 출석 수정) · gates.spec.ts(게이트 렌더 차단) · guide.spec.ts(캡처 스켈레톤·오류·미리보기 메타·공유 버튼·주소 갱신·이름 검색 절) · homeroom.spec.ts(교사 저장 400·메인·`/members` 반 머리·새친구 칩·교사 팝업 반 배정·학생 팝업 담당 교사·교적부 칩) · attendance-grade.spec.ts(교적부 출석등급 컬럼 위치·경계값·새친구·응답 실패·정렬·막대 색) · name-search.spec.ts(메인 이름 검색 — 터치·마우스 프로필, 연속 체크·실행 취소·미출석만·떠 있는 버튼·뒤로가기·동작 줄이기·게이트. 가짜 서버가 토글 POST를 상태에 반영) · birthday.spec.ts(생일자 월·일·음력) · history-teachers.spec.ts(`/history` 선생님 포함 체크박스 — 기본 체크, 해제 시 1주·4주 인원·선생님 카드·배지 명단·예배 주 수, 예배·날짜 변경 뒤 유지) · history-new-year.spec.ts(`/history` 첫 주일 전 안내·요청 없음, 첫 주일 장결자 뺀 인원) · back-link.spec.ts(돌아가기 버튼이 320~1280px에서 보이고 제목·옆 버튼과 겹치지 않는지, 이동할 화면) · api-auth.spec.ts(실제 라우트 — 데이터 API 401·탭 열쇠·role·시도 제한·새 탭 재로그인·보안 헤더) · mock.ts(가짜 응답, guide/mock/data.json 더미 재사용) · auth.ts(더미 비밀번호 로그인 헬퍼)
next.config.ts                          ✅ 보안 헤더(모든 경로 X-Frame-Options·Referrer-Policy·nosniff·X-Robots-Tag noindex, `/api/*` Cache-Control no-store). 개발 서버(phase)일 때만 pageExtensions에 `local.tsx`/`local.ts` 추가 — `*.local.*` 라우트는 운영 빌드에 들어가지 않는다. **E2E로는 못 잡으므로** `npm run build` 직후 `node scripts/verify-local-only-routes.mjs`로 확인
playwright.config.ts                    ✅ webServer = 구글 환경변수 무효값 + 더미 비밀번호·`AUTH_SECRET`(`tests/e2e/auth.ts`) + 포트 3200. **평소 dev 서버를 끄고 실행한다**

scripts/verify-absence.mjs              ✅ 장결 규칙·API·집계 검사 — 실제 라우트를 실행하고 googleapis만 메모리 시트로 바꾼다(실시트 미접속)
scripts/export-registry.mjs             ✅ 교적부 엑셀 저장(`registry-export` 스킬) — 운영 시트 읽기 전용, 바탕화면에 xlsx. 요청할 때만 실행
scripts/export-registry-lib.mjs         ✅ 위 스크립트의 순수 함수 — 화면 유틸 .ts(attendance-count·attendance-grade·date·phone)를 그대로 import. 세션·학년은 화면처럼 값 그대로 비교. 검사는 verify-export-registry.mjs(실시트 미접속)
.claude/skills/registry-export/         ✅ 교적부 엑셀 저장 절차 — 요청 문장 → 인자(세션·--split·학년)

guide/                                  ✅ 사용 안내 캡처 작업 폴더(배포·앱 참조 없음) — 실행 방법은 guide/README.md
├── mock/                               가짜 시트: data.json(더미 명단) + intercept.js(촬영 브라우저 fetch 가로채기, 시계를 최근 일요일 11:00으로 고정)
├── capture/capture.mjs                 shots.json대로 촬영 → capture/raw/(git 제외). 시작 시 서버가 실시트에 연결돼 있으면(200) 중단
├── pages/                              shots.json(촬영 목록) · frame.html + compose.mjs(휴대폰 틀·빨간 네모 합성)
└── output/                             완성본 → public/guide/로 복사
```

⚠️ **사용 안내 캡처는 실시트로 찍지 않는다.** 촬영용 서버는 구글 환경변수 3개를 무효값으로 덮어 별도 포트(3100)로 띄우고,
가짜 데이터는 촬영 브라우저 안에서만 공급된다 — 그 서버를 일반 브라우저로 열면 명단이 오류로 나오는 게 정상이다.

## 비즈니스 로직 요약

1. **세션 분리**: 오전/오후 세션별로 학생과 교사 데이터가 완전히 분리됨
2. **정렬 기준**: 학년 → 반 → 이름순 (한국어 localeCompare). 카드 묶음은 1·2·3학년 → 새친구 → 선생님 → 확인 필요
3. **교사 팀 순서**: 교역자 → 총무팀 → 예배지원팀 → 1학년교사 → 2학년교사 → 3학년교사 → 인턴교사 → 새친구반
4. **학생 ID 생성**: `연도-학년-반-순번(3자리)` 형식, 같은 그룹 내 최대 순번 + 1
5. **요약 통계**: 전체 인원 / 출석 인원 / 결석 인원 / 출석률(%)
6. **날짜 기준**: 한국 시간(Asia/Seoul) 기준 오늘 날짜

## 환경변수 목록

```env
# Google Sheets API (Service Account)
GOOGLE_SERVICE_ACCOUNT_EMAIL=
GOOGLE_PRIVATE_KEY=
GOOGLE_SPREADSHEET_ID=
# 연도별 시트 — {"2026":"<시트 ID>","2027":"<시트 ID>"}. 한국 시간 1/1 00:00에 그해 시트로 저절로 바뀐다.
# 없거나 깨지면 GOOGLE_SPREADSHEET_ID 한 시트로 동작한다(그래서 GOOGLE_SPREADSHEET_ID는 올해 시트 ID로 둔다).
# .env.local에서는 값을 작은따옴표로 감싼다. 운영 절차: docs/yearly-sheet-operation.md
GOOGLE_SPREADSHEET_IDS=

# 관리자 비밀번호 (/members · /absentees · /notes/summary · /teachers 게이트)
ADMIN_PASSWORD=

# 교사용 비밀번호 (공개 3화면: /, /history, /birthday + 사용 안내 /guide 게이트)
SESSION_PASSWORD=

# 교역자용 비밀번호 (/registry 교적부 게이트 — 교역자·부장집사 전용)
# 교적부는 개발 서버 전용이라 로컬 .env.local에만 있으면 된다 (운영 Vercel에는 없어도 됨)
# 누락 시 /api/auth가 500을 반환해 교적부가 열리지 않는다
REGISTRY_PASSWORD=

# 말씀노트 QR 토큰 비밀값 (유출 시 교체 후 QR 전체 재인쇄)
NOTES_QR_SECRET=

# 로그인 쿠키 서명 비밀값 — 데이터 API 서버 인증. 없으면 로그인·데이터 API 모두 500
# 바꾸면 모든 기기가 다시 로그인한다. 로컬과 Vercel은 서로 다른 값을 쓴다
AUTH_SECRET=
```

실제 값은 `.env.local`에만 작성하고, `docs/context-notes.md`나 코드 주석에도 평문으로 남기지 않습니다.
