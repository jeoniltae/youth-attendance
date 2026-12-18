// 데이터 API 서버 인증 E2E — 가짜 응답 없이 실제 라우트를 부른다.
// 테스트 서버는 구글 설정이 무효값이라, 인증을 통과한 요청은 시트 접근 단계에서 500이 된다(실시트 미접속)

import { expect, test } from "@playwright/test";
import { FIRST_STUDENT, mockGateApis } from "./mock";
import { PASSWORD, loginApi, uniqueIp } from "./auth";

const DATA_APIS: { method: "get" | "post" | "put" | "delete"; url: string }[] = [
  { method: "get", url: "/api/roster?session=오전" },
  { method: "get", url: "/api/attendance?date=2026-03-01&session=오전" },
  { method: "post", url: "/api/attendance" },
  { method: "get", url: "/api/attendance/range?from=2026-01-01&to=2026-03-01" },
  { method: "get", url: "/api/birthdays?session=오전" },
  { method: "get", url: "/api/summary?date=2026-03-01&session=오전" },
  { method: "get", url: "/api/students?session=오전" },
  { method: "post", url: "/api/students" },
  { method: "put", url: "/api/students/S-0000-000" },
  { method: "delete", url: "/api/students/S-0000-000" },
  { method: "put", url: "/api/students/S-0000-000/absence" },
  { method: "get", url: "/api/teachers?session=오전" },
  { method: "post", url: "/api/teachers" },
  { method: "put", url: "/api/teachers/T-0000-000" },
  { method: "delete", url: "/api/teachers/T-0000-000" },
  { method: "get", url: "/api/absences?session=오전" },
  { method: "put", url: "/api/absences" },
  { method: "get", url: "/api/stats?session=오전" },
  { method: "get", url: "/api/stats/member?id=S-0000-000" },
  { method: "get", url: "/api/notes/summary?period=2026-1" },
  { method: "get", url: "/api/stats/rates" },
  { method: "get", url: "/api/registry?session=오전" },
];

test("로그인 없이 부르면 모든 데이터 API가 401이고 다시 물을 게이트를 알려 준다", async ({ request }) => {
  for (const { method, url } of DATA_APIS) {
    const res = await request[method](url, { data: method === "get" ? undefined : {} });
    expect(res.status(), `${method} ${url}`).toBe(401);
    expect(res.headers()["x-auth-required"], `${method} ${url}`).toBeTruthy();
  }
});

test("교사용 쿠키가 있어도 탭 열쇠가 없거나 다르면 401, 맞으면 인증을 지난다", async ({ request }) => {
  const headers = await loginApi(request, "session");

  expect((await request.get("/api/roster?session=오전")).status()).toBe(401);
  expect(
    (await request.get("/api/roster?session=오전", { headers: { "X-Auth-Tab": "e2e-other-tab-000000000" } })).status(),
  ).toBe(401);
  // 무효 구글 설정이라 시트 단계에서 500 — 401이 아니면 인증은 통과한 것
  expect((await request.get("/api/roster?session=오전", { headers })).status()).toBe(500);
});

test("교사용 쿠키로는 관리자·교역자 API가 401이다", async ({ request }) => {
  const headers = await loginApi(request, "session");
  for (const url of ["/api/students?session=오전", "/api/notes/summary?period=2026-1", "/api/registry?session=오전"]) {
    expect((await request.get(url, { headers })).status(), url).toBe(401);
  }
  const bulk = await request.put("/api/absences", { headers, data: { ids: ["S-0000-000"], absent: true } });
  expect(bulk.status(), "일괄 장결 지정").toBe(401);
  // 출석 저장은 교사용·관리자 둘 다 허용
  expect((await request.post("/api/attendance", { headers, data: {} })).status()).toBe(400);
});

test("관리자 요청은 쿠키 만료를 다시 채운다(30분 미사용 만료)", async ({ request }) => {
  const headers = await loginApi(request, "admin");
  const res = await request.get("/api/students?session=오전", { headers });
  expect(res.status()).toBe(500);
  expect(res.headers()["set-cookie"] ?? "").toContain("auth_admin=");
});

test("틀린 비밀번호는 1초 늦게 답하고, 10번 틀리면 같은 IP는 막힌다", async ({ request }) => {
  const ip = uniqueIp();
  const attempt = (password: string, from = ip) =>
    request.post("/api/auth", {
      data: { password, role: "session", tab: "e2e-throttle-tab-00000" },
      headers: { "x-forwarded-for": from },
    });

  const started = Date.now();
  expect((await attempt("wrong")).status()).toBe(401);
  expect(Date.now() - started).toBeGreaterThanOrEqual(900);

  // 나머지 9번은 동시에 — 실패 기록은 지연 전에 남는다
  const rest = await Promise.all(Array.from({ length: 9 }, () => attempt("wrong")));
  expect(rest.map((r) => r.status())).toEqual(Array(9).fill(401));

  // 11번째는 맞는 비밀번호여도 막힌다
  expect((await attempt(PASSWORD.session)).status()).toBe(429);

  // 다른 IP의 맞는 비밀번호는 지연 없이 통과
  const okStarted = Date.now();
  expect((await attempt(PASSWORD.session, uniqueIp())).status()).toBe(200);
  expect(Date.now() - okStarted).toBeLessThan(900);
});

test("시도 제한은 비밀번호 종류별로 세고, 교사용 로그인 성공이 관리자 기록을 지우지 못한다", async ({ request }) => {
  const ip = uniqueIp();
  const attempt = (role: "session" | "admin", password: string) =>
    request.post("/api/auth", {
      data: { password, role, tab: "e2e-throttle-tab-00000" },
      headers: { "x-forwarded-for": ip },
    });

  const wrong = await Promise.all(Array.from({ length: 10 }, () => attempt("admin", "wrong")));
  expect(wrong.map((r) => r.status())).toEqual(Array(10).fill(401));

  // 같은 IP라도 교사용 로그인은 막히지 않는다
  expect((await attempt("session", PASSWORD.session)).status()).toBe(200);
  // 교사용 성공 뒤에도 관리자는 그대로 막혀 있다
  expect((await attempt("admin", PASSWORD.admin)).status()).toBe(429);
});

test("동시에 몰아 보내도 한도(10번)를 넘는 시도는 비밀번호 비교 없이 막힌다", async ({ request }) => {
  const ip = uniqueIp();
  const burst = await Promise.all(
    Array.from({ length: 15 }, () =>
      request.post("/api/auth", {
        data: { password: "wrong", role: "admin", tab: "e2e-throttle-tab-00000" },
        headers: { "x-forwarded-for": ip },
      }),
    ),
  );
  const statuses = burst.map((r) => r.status());
  expect(statuses.filter((s) => s === 401)).toHaveLength(10);
  expect(statuses.filter((s) => s === 429)).toHaveLength(5);
});

test("로그인한 탭을 두고 새 탭을 열면 다시 비밀번호를 묻고, 주소창으로 API를 열면 401이다", async ({ context, page }) => {
  await mockGateApis(page);
  await page.goto("/");
  await page.getByPlaceholder("비밀번호를 입력하세요").fill(PASSWORD.session);
  await page.getByRole("button", { name: "입장" }).click();
  await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();

  // 새 탭 — 쿠키는 같은 브라우저라 공유되지만 sessionStorage(탭 열쇠·통과 표시)는 없다
  // 가짜 응답을 걸지 않는다 — 주소창 직접 접근까지 가로채면 401 확인이 안 된다
  const fresh = await context.newPage();
  await fresh.goto("/");
  await expect(fresh.getByRole("button", { name: "입장" })).toBeVisible();
  await expect(fresh.getByText(FIRST_STUDENT)).toHaveCount(0);

  const direct = await fresh.goto("/api/roster?session=오전");
  expect(direct?.status()).toBe(401);
});

test("보안 헤더 — 페이지는 iframe 금지·noindex, API는 저장 금지", async ({ request }) => {
  const page = await request.get("/guide");
  expect(page.headers()["x-frame-options"]).toBe("DENY");
  expect(page.headers()["referrer-policy"]).toBe("no-referrer");
  expect(page.headers()["x-content-type-options"]).toBe("nosniff");
  expect(page.headers()["x-robots-tag"]).toContain("noindex");

  const api = await request.get("/api/roster?session=오전");
  expect(api.headers()["cache-control"]).toContain("no-store");
});
