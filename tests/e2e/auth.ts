// E2E 로그인 헬퍼 — playwright.config.ts가 테스트 서버에 넣는 더미 비밀번호로 /api/auth에 로그인한다(실제 비밀번호 아님)

import { expect, type APIRequestContext } from "@playwright/test";

export const E2E_AUTH_ENV = {
  AUTH_SECRET: "e2e-auth-secret-not-for-production",
  SESSION_PASSWORD: "e2e-session-pw",
  REGISTRY_PASSWORD: "e2e-registry-pw",
  ADMIN_PASSWORD: "e2e-admin-pw",
};

export type Role = "session" | "registry" | "admin";

export const PASSWORD: Record<Role, string> = {
  session: E2E_AUTH_ENV.SESSION_PASSWORD,
  registry: E2E_AUTH_ENV.REGISTRY_PASSWORD,
  admin: E2E_AUTH_ENV.ADMIN_PASSWORD,
};

let ipSeq = 0;
// 로그인 시도 제한은 IP별이라, 테스트마다 다른 IP로 보내 서로 섞이지 않게 한다
export function uniqueIp(): string {
  ipSeq += 1;
  return `10.${process.pid % 250}.${Math.floor(ipSeq / 250)}.${ipSeq % 250}`;
}

/** 로그인해 쿠키를 request 컨텍스트에 남기고, 데이터 API에 붙일 탭 열쇠 헤더를 돌려준다 */
export async function loginApi(
  request: APIRequestContext,
  role: Role,
  tab = `e2e-tab-${role}-0000000000`,
): Promise<Record<string, string>> {
  const res = await request.post("/api/auth", {
    data: { password: PASSWORD[role], role, tab },
    headers: { "x-forwarded-for": uniqueIp() },
  });
  expect(res.status()).toBe(200);
  return { "X-Auth-Tab": tab };
}
