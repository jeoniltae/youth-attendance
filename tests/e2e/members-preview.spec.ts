// /members?year= 내년 명단 미리보기 E2E — 읽기 전용(쓰기·통계·장결 UI 없음), 잘못된 연도 안내, 게이트·캐시 분리.
// 학생·교사 API는 page.route가 연도별 더미 명단으로 답하므로 서버·시트에 닿지 않는다

import { expect, test, type Page } from "@playwright/test";
import data from "../../guide/mock/data.json";
import { FIRST_STUDENT, mockGateApis } from "./mock";

// 브라우저 시계를 2026년 12월로 — 올해 = 2026, 미리보기 = 2027
const DECEMBER = new Date("2026-12-27T11:00:00+09:00");
const NEXT_YEAR_STUDENT = "새해학생";

const student = (overrides: Record<string, string>) => ({
  ...data.defaults.student,
  ...data.students[0],
  session: "오전",
  absentSince: "",
  ...overrides,
});
const THIS_YEAR = [student({})];
const NEXT_YEAR = [student({ id: "2026-1-1-001", grade: "2", class: "3", name: NEXT_YEAR_STUDENT })];

interface Requests {
  years: (string | null)[];
  other: string[];
}

async function mockMembers(page: Page, missingYears: string[] = []): Promise<Requests> {
  const requests: Requests = { years: [], other: [] };
  await page.route("**/api/students?*", (route) => {
    const year = new URL(route.request().url()).searchParams.get("year");
    requests.years.push(year);
    if (year && missingYears.includes(year)) return route.fulfill({ status: 404, json: { error: "e2e" } });
    return route.fulfill({ json: { students: year === "2027" ? NEXT_YEAR : THIS_YEAR } });
  });
  await page.route("**/api/teachers?*", (route) => {
    const year = new URL(route.request().url()).searchParams.get("year");
    if (year && missingYears.includes(year)) return route.fulfill({ status: 404, json: { error: "e2e" } });
    return route.fulfill({ json: { teachers: [] } });
  });
  // 미리보기에서는 통계·장결 API를 부르지 않아야 한다 — 불리면 기록만 하고 빈 응답
  for (const pattern of ["**/api/stats**", "**/api/absences**", "**/api/member-stats**"]) {
    await page.route(pattern, (route) => {
      requests.other.push(route.request().url());
      return route.fulfill({ json: {} });
    });
  }
  return requests;
}

async function goClientSide(page: Page, path: string) {
  await page.evaluate((target) => {
    (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(target);
  }, path);
  await expect(page).toHaveURL(path);
}

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(DECEMBER);
});

test.describe("관리자 인증 뒤", () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => sessionStorage.setItem("admin_token", "e2e"));
  });

  test("내년 명단을 배지와 함께 읽기 전용으로 보여 준다", async ({ page }) => {
    const requests = await mockMembers(page);
    await page.goto("/members?year=2027");

    await expect(page.getByText("2027 · 미리보기(읽기 전용)")).toBeVisible();
    await expect(page.getByText(NEXT_YEAR_STUDENT)).toBeVisible();
    await expect(page.getByText(FIRST_STUDENT)).toHaveCount(0);
    expect(requests.years).toContain("2027");

    // 쓰기·통계·장결·교사 현황·말씀노트 진입이 없다
    for (const name of [/학생/, /교사/, /새친구/, /1년 통계/]) {
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    }
    for (const name of ["장결자", "말씀노트", "교사 현황"]) {
      await expect(page.getByRole("link", { name })).toHaveCount(0);
    }

    // 카드는 눌러도 수정 팝업이 열리지 않는다
    await page.getByText(NEXT_YEAR_STUDENT).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    expect(requests.other).toEqual([]);

    // 올해 명단으로 돌아가면 쓰기 버튼과 올해 명단
    await page.getByRole("link", { name: "올해 명단으로" }).click();
    await expect(page).toHaveURL("/members");
    await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();
    await expect(page.getByText(NEXT_YEAR_STUDENT)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /1년 통계/ })).toBeVisible();
  });

  test("올해 명단을 본 뒤 미리보기로 가도 올해 캐시가 섞이지 않는다", async ({ page }) => {
    await mockMembers(page);
    await page.goto("/members");
    await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();

    await goClientSide(page, "/members?year=2027");
    await expect(page.getByText("2027 · 미리보기(읽기 전용)")).toBeVisible();
    await expect(page.getByText(NEXT_YEAR_STUDENT)).toBeVisible();
    await expect(page.getByText(FIRST_STUDENT)).toHaveCount(0);
  });

  test("올해 연도를 주면 평소 화면이다", async ({ page }) => {
    const requests = await mockMembers(page);
    await page.goto("/members?year=2026");
    await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();
    await expect(page.getByText(/미리보기/)).toHaveCount(0);
    await expect(page.getByRole("button", { name: /1년 통계/ })).toBeVisible();
    expect(requests.years.every((y) => y === null)).toBe(true);
  });

  test("시트가 없는 연도는 다시 시도하지 않고 안내만 보인다", async ({ page }) => {
    const requests = await mockMembers(page, ["2030"]);
    await page.goto("/members?year=2030");
    await expect(page.getByText("2030년 명단이 아직 준비되지 않았습니다 (시트 연결 전)")).toBeVisible();
    await expect(page.getByText(FIRST_STUDENT)).toHaveCount(0);
    expect(requests.years).toEqual(["2030"]);
  });

  test("숫자가 아닌 연도는 명단을 요청하지 않고 안내만 보인다", async ({ page }) => {
    const requests = await mockMembers(page);
    await page.goto("/members?year=abc");
    await expect(page.getByText("연도가 올바르지 않습니다. 주소의 year 값을 확인해주세요.")).toBeVisible();
    await expect(page.getByText(FIRST_STUDENT)).toHaveCount(0);
    expect(requests.years).toEqual([]);
  });
});

test("다른 화면은 ?year=를 붙여도 올해 명단을 보여 준다", async ({ page }) => {
  await mockGateApis(page);
  const rosterUrls: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/roster")) rosterUrls.push(request.url());
  });
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
  await page.goto("/?year=2027");
  await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();
  await expect(page.getByText(/미리보기/)).toHaveCount(0);
  expect(rosterUrls.length).toBeGreaterThan(0);
  expect(rosterUrls.every((url) => !url.includes("year="))).toBe(true);
});

test.describe("관리자 인증 전", () => {
  test("주소창으로 들어오면 게이트만 보이고 명단을 요청하지 않는다", async ({ page }) => {
    const requests = await mockMembers(page);
    await page.goto("/members?year=2027");
    await expect(page.getByRole("button", { name: "입장" })).toBeVisible();
    await expect(page.getByText(NEXT_YEAR_STUDENT)).toHaveCount(0);
    expect(requests.years).toEqual([]);
  });

  test("메인을 거쳐 들어와도 게이트 뒤에 명단이 없다", async ({ page }) => {
    await mockGateApis(page);
    const requests = await mockMembers(page);
    await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
    await page.goto("/");
    await expect(page.getByRole("button", { name: FIRST_STUDENT })).toBeVisible();

    await goClientSide(page, "/members?year=2027");
    await expect(page.getByRole("button", { name: "입장" })).toBeVisible();
    await expect(page.getByText(NEXT_YEAR_STUDENT)).toHaveCount(0);
    expect(requests.years).toEqual([]);
  });
});
