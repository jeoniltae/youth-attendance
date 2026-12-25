# 보안 체크리스트

이 저장소는 public으로 운영됩니다. 커밋하기 전에 아래 항목을 확인하세요.

## 매 커밋 전 확인

- [ ] `git status`로 추가되는 파일 목록을 확인했다 (`.env`, `legacy-gas.json`이 포함되어 있지 않은지)
- [ ] 코드, 주석, 테스트 데이터에 실제 학생/교사 이름·전화번호·주소·생년월일을 쓰지 않았다 (더미 데이터 사용)
- [ ] 코드에 실제 스프레드시트 ID, API 키, 비밀번호를 하드코딩하지 않았다
- [ ] 스크린샷이나 README에 실제 데이터가 찍힌 화면을 올리지 않았다

## 프로젝트 세팅 시 1회 확인

- [ ] `.gitignore`에 `.env*`, `docs/legacy-gas.json`이 포함되어 있다
- [ ] `.env.local`을 만들어 실제 값을 채웠고, 이 파일이 git에 추적되지 않는다 (`git status`에 안 보여야 함)
- [ ] Google Service Account의 권한이 해당 스프레드시트 1개로만 제한되어 있다 (전체 Drive 권한 부여하지 않음)
- [ ] 관리자 비밀번호가 충분히 복잡하다 (생일, 전화번호 뒷자리 등 추측 가능한 값 금지)

## 만약 실수로 민감 정보를 커밋했다면

1. 아직 푸시하지 않았다면: `git reset --soft HEAD~1`로 직전 커밋을 취소하고 파일을 `.gitignore`에 추가한 뒤 다시 커밋한다.
2. 이미 푸시했다면: `.gitignore` 추가만으로는 git 히스토리에 남은 내용이 제거되지 않는다. `git filter-repo` 또는 `BFG Repo-Cleaner`로 히스토리에서 완전히 삭제해야 한다.
3. 노출된 값이 비밀번호나 API 키라면: 히스토리 정리와 무관하게 해당 값을 즉시 재발급하거나 변경한다 (Google Cloud Console에서 Service Account 키 재발급, `ADMIN_PASSWORD` 변경).
4. 노출된 값이 학생 개인정보라면: 즉시 비공개 처리하거나 히스토리 정리 후 영향 범위를 확인한다.

## 배포 환경(Vercel) 환경변수 등록

로컬 `.env.local`은 git에 올라가지 않으므로, Vercel 배포 시에는 Vercel 대시보드의 Environment Variables에 동일한 값을 별도로 등록해야 한다.

- `GOOGLE_SERVICE_ACCOUNT_EMAIL`
- `GOOGLE_PRIVATE_KEY`
- `GOOGLE_SPREADSHEET_ID` (올해 시트 — 매핑이 없거나 깨졌을 때 쓰는 시트)
- `GOOGLE_SPREADSHEET_IDS` (연도별 시트 JSON `{"2026":"…","2027":"…"}` — 12월에 새해 시트를 넣고 재배포. Vercel 칸에는 바깥 따옴표 없이. 절차: `docs/yearly-sheet-operation.md`)
- `ADMIN_PASSWORD` (/members·/teachers 관리자 게이트)
- `SESSION_PASSWORD` (/, /history, /birthday 공개 화면 + /guide 사용 안내 교사용 게이트)
- `REGISTRY_PASSWORD` (/registry 교적부 — 교역자·부장집사 전용 게이트)
- `NOTES_QR_SECRET` (말씀노트 QR 토큰 — 유출 시 교체 후 QR 전체 재인쇄)
  - **등록을 빠뜨리면 `/api/auth`가 500을 반환해 교적부가 아예 열리지 않는다.** 소수만 쓰는
    화면이라 한참 뒤에야 발견될 수 있으므로, 등록 직후 실제로 `/registry`를 열어 확인한다.
- `AUTH_SECRET` (로그인 쿠키 서명 — `.env.local`과 **다른** 무작위 값. 빠뜨리면 로그인과 모든 데이터 API가 500이라 출석부가 열리지 않는다. 바꾸면 모든 기기가 다시 로그인)
  - 만드는 법: `node -e "console.log(crypto.randomBytes(32).toString('base64url'))"`
  - **배포보다 먼저 등록하고, 예배 시간을 피해 배포한다**(배포 직후 태블릿도 한 번 다시 로그인해야 한다)

## 운영 수칙 (코드가 아니라 사람이 챙길 것)

앱의 서버 인증(2026-12-11)은 코드의 구멍만 막는다. 아래는 그대로 남는 위험이라 사람이 챙긴다.

- [ ] 학기·교사가 바뀔 때 공유 비밀번호(`SESSION_PASSWORD` 등)를 바꾼다 — Vercel 환경변수만 바꾸면 된다
- [ ] 구글 스프레드시트 공유 대상이 서비스 계정과 꼭 필요한 사람뿐인지, "링크가 있는 모든 사용자" 공유가 아닌지 확인한다
- [ ] Vercel·구글·GitHub 계정에 2단계 인증을 켠다
- [ ] 예배가 끝나면 태블릿의 출석 탭을 닫는다. 가능하면 기기의 '사용법 유도된 접근'(iPad)·'앱 고정'(안드로이드)을 쓴다
