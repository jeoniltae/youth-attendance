import { defineConfig } from "@playwright/test";
import { E2E_AUTH_ENV } from "./tests/e2e/auth";

const PORT = 3200;

export default defineConfig({
  testDir: "./tests/e2e",
  use: { baseURL: `http://localhost:${PORT}` },
  webServer: {
    // 구글 설정을 무효값으로 덮는다 — 프로세스 환경변수가 .env.local보다 우선이라 이 서버는 실시트에 닿을 수 없다
    command: `npx next dev -p ${PORT}`,
    url: `http://localhost:${PORT}`,
    reuseExistingServer: false,
    env: {
      GOOGLE_SPREADSHEET_ID: "disabled-for-e2e",
      // 연도별 매핑도 비워 둔다 — 빈 값도 "정해진 값"이라 .env.local의 실제 매핑이 들어오지 않는다
      GOOGLE_SPREADSHEET_IDS: "",
      GOOGLE_SERVICE_ACCOUNT_EMAIL: "disabled@e2e.invalid",
      GOOGLE_PRIVATE_KEY: "disabled",
      // 로그인 비밀번호·쿠키 서명값도 더미로 덮는다 — .env.local의 실제 비밀번호를 테스트가 쓰지 않게
      ...E2E_AUTH_ENV,
    },
  },
});
