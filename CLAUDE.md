# 고등부 전자출석부 — 프로젝트 컨텍스트

@AGENTS.md

## Claude 작업 방식

- 핵심 규칙(문서 지도·보안·실시트 안전·인증 게이트·검증 순서)은 위 `@AGENTS.md`로 함께 읽힙니다. 설계 상세(인증 구조 전문·시트 구조·타입·화면·API·폴더 구조·환경변수)는 `docs/architecture.md`에 있으니 필요할 때 엽니다.
- 새 기능은 `/feature-workflow`로 진행합니다. 프로젝트 설정은 `.claude/feature-workflow.md`.
- 기존 기능 영향도 검사는 `regression-check` 스킬(`.claude/skills/regression-check/`)로 합니다.
- 학생 비고를 운영 시트에 직접 추가·수정할 때는 `student-notes` 스킬(`.claude/skills/student-notes/`)을 씁니다. 운영 시트를 고치므로 사용자가 요청할 때만 씁니다.
- 교적부 명단을 엑셀로 저장할 때는 `registry-export` 스킬(`.claude/skills/registry-export/`)을 씁니다. 운영 시트를 읽기만 하고 바탕화면에 xlsx를 만들며, 사용자가 요청할 때만 씁니다. 만든 파일은 열지 않습니다.
- BUILD 중에는 커밋하지 않습니다. 커밋·푸시는 사용자가 직접 하며, 요청받으면 커밋 메시지 초안만 제시합니다.
- 폴더 구조·API·화면·환경변수가 바뀌면 `docs/architecture.md`의 해당 표를 갱신합니다.
