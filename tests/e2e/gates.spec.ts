// 게이트 렌더 차단 E2E — 캐시 누수는 다른 화면을 거쳐 이동할 때만 드러나므로 클라이언트 이동으로 들어간다

import { expect, test, type Page } from "@playwright/test";
import data from "../../guide/mock/data.json";
import { FIRST_STUDENT, mockGateApis } from "./mock";

async function goClientSide(page: Page, path: string) {
  await page.evaluate((target) => {
    (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(target);
  }, path);
  await expect(page).toHaveURL(path);
}

async function expectGateOnly(page: Page) {
  await expect(page.getByRole("button", { name: "입장" })).toBeVisible();
  await expect(page.getByText(FIRST_STUDENT)).toHaveCount(0);
}

test.beforeEach(async ({ page }) => {
  await mockGateApis(page);
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
});

for (const path of ["/registry", "/teachers"]) {
  test(`메인에서 명단을 받은 뒤 ${path}로 가도 게이트 뒤에 명단이 없다`, async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();

    await goClientSide(page, path);
    await expectGateOnly(page);
  });
}

test("시상 명단을 본 뒤 인증이 풀리면 다시 들어와도 게이트 뒤에 명단이 없다", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("admin_token", "e2e"));
  await goClientSide(page, "/notes/summary");
  await expect(page.getByText(FIRST_STUDENT)).toBeVisible();

  await goClientSide(page, "/");
  await page.evaluate(() => sessionStorage.removeItem("admin_token"));
  await goClientSide(page, "/notes/summary");
  await expectGateOnly(page);
});

test("/members에서 명단을 받은 뒤 인증이 풀리면 장결자 화면 게이트 뒤에 이름과 숫자가 없다", async ({ page }) => {
  const students = data.students.slice(0, 3).map((s) => ({
    ...data.defaults.student,
    ...s,
    session: "오전",
    absentSince: s.name === FIRST_STUDENT ? "2026-10-18" : "",
  }));
  const stats = { [students[0].id]: { lastDate: "", missedWeeks: 0, attendedSince: 0, recent: false } };
  await page.route("**/api/students?*", (route) => route.fulfill({ json: { students } }));
  await page.route("**/api/teachers?*", (route) => route.fulfill({ json: { teachers: [] } }));
  await page.route("**/api/absences?*", (route) => route.fulfill({ json: { serviceWeeks: 0, candidateIds: [], stats } }));
  await page.goto("/");
  await expect(page.getByRole("button", { name: students[1].name })).toBeVisible();
  await page.evaluate(() => sessionStorage.setItem("admin_token", "e2e"));
  await goClientSide(page, "/absentees");
  await expect(page.getByText(FIRST_STUDENT).first()).toBeVisible();

  await goClientSide(page, "/members");
  await expect(page.getByText(students[1].name).first()).toBeVisible();
  await page.evaluate(() => sessionStorage.removeItem("admin_token"));
  await goClientSide(page, "/absentees");
  await expectGateOnly(page);
  await expect(page.getByText(/\d명/)).toHaveCount(0);
});

test("서버가 401을 주면 명단을 보던 화면이 게이트로 돌아간다", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();

  // 이후 폴링부터 서버가 인증을 거절한다(쿠키 만료·다른 탭 로그인 등)
  await page.route("**/api/roster?*", (route) =>
    route.fulfill({ status: 401, headers: { "X-Auth-Required": "session" }, json: { error: "e2e" } }),
  );
  await page.clock.runFor(31_000);
  await expectGateOnly(page);
});

test.describe("교적부·관리자 30분 자동 로그아웃", () => {
  // 시계를 30분 넘게 돌려 단독으로도 10초 넘게 걸린다 — 전체 실행(병렬)에서 기본 30초를 넘기지 않게 늘린다
  test.describe.configure({ timeout: 90_000 });

  const MINUTE = 60_000;

  async function openMembers(page: Page) {
    const students = data.students.slice(0, 3).map((s) => ({ ...data.defaults.student, ...s, session: "오전" }));
    await page.route("**/api/students?*", (route) => route.fulfill({ json: { students } }));
    await page.route("**/api/teachers?*", (route) => route.fulfill({ json: { teachers: [] } }));
    await page.route("**/api/stats?*", (route) => route.fulfill({ status: 500, json: { error: "e2e" } }));
    // 입력이 있으면 1분에 한 번 쿠키를 갱신한다 — 가짜 서버는 통과시킨다
    await page.route("**/api/auth?role=*", (route) => route.fulfill({ status: 204 }));
    await page.addInitScript(() => sessionStorage.setItem("admin_token", "e2e"));
    await page.clock.install();
    await page.goto("/members");
    await expect(page.getByText(FIRST_STUDENT).first()).toBeVisible();
  }

  test("/members에서 30분 동안 입력이 없으면 게이트로 돌아가고 명단이 사라진다", async ({ page }) => {
    await openMembers(page);
    await page.clock.runFor(31 * MINUTE);
    await expectGateOnly(page);
  });

  test("입력이 이어지면 30분이 지나도 로그인이 유지된다", async ({ page }) => {
    await openMembers(page);
    await page.clock.runFor(20 * MINUTE);
    await page.mouse.move(100, 100);
    await page.clock.runFor(20 * MINUTE);
    await expect(page.getByText(FIRST_STUDENT).first()).toBeVisible();
    await expect(page.getByRole("button", { name: "입장" })).toHaveCount(0);
  });
});

test("교사용 출석 화면은 30분 넘게 입력이 없어도 로그아웃되지 않는다", async ({ page }) => {
  await page.clock.install();
  await page.goto("/");
  await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();
  await page.clock.runFor(31 * 60_000);
  await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();
  await expect(page.getByRole("button", { name: "입장" })).toHaveCount(0);
});
