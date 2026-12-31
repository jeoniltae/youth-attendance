// 새해 첫 주일 전후의 출석 현황 E2E — 더미 명단 가짜 응답, 서버·시트에 닿지 않는다

import { expect, test, type Page } from "@playwright/test";

const STUDENTS = [
  { id: "s-1", session: "오전", grade: "1", class: "1", name: "홍길동" },
  { id: "s-2", session: "오전", grade: "1", class: "1", name: "박민수" },
  { id: "s-3", session: "오전", grade: "2", class: "", name: "이영희", absentSince: "2026-12-13" },
];

async function openHistory(page: Page, day: string) {
  const attendanceDates: (string | null)[] = [];
  await page.clock.setFixedTime(new Date(`${day}T11:00:00+09:00`));
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
  await page.route("**/api/roster?*", (route) => route.fulfill({ json: { students: STUDENTS, teachers: [] } }));
  await page.route("**/api/attendance?*", (route) => {
    const date = new URL(route.request().url()).searchParams.get("date");
    attendanceDates.push(date);
    // 서버처럼 날짜가 비면 400
    return date
      ? route.fulfill({ json: { studentIds: ["s-1"] } })
      : route.fulfill({ status: 400, json: { error: "날짜와 세션은 필수입니다" } });
  });
  await page.goto("/history");
  return attendanceDates;
}

for (const day of ["2027-01-01", "2027-01-02"]) {
  test(`${day} — 첫 주일 전에는 안내만 나오고 출석을 요청하지 않는다`, async ({ page }) => {
    const attendanceDates = await openHistory(page, day);
    await expect(page.getByText("출석 현황은 첫 주일인 1월 3일부터 볼 수 있어요")).toBeVisible();
    await expect(page.getByRole("link", { name: "출석체크" })).toBeVisible();
    await page.waitForLoadState("networkidle");
    await expect(page.getByText("데이터를 불러오지 못했습니다")).toHaveCount(0);
    // 장결자가 섞인 인원 숫자도 없다
    await expect(page.locator("number-flow-react")).toHaveCount(0);
    expect(attendanceDates).toEqual([]);
  });
}

test("2027-01-03 — 첫 주일부터 장결자를 뺀 인원이 나온다", async ({ page }) => {
  const attendanceDates = await openHistory(page, "2027-01-03");
  await expect(page.getByRole("heading", { name: "1학년", exact: true })).toBeVisible();
  await expect(page.getByText("올해 첫 예배 전이에요")).toHaveCount(0);
  await expect
    .poll(() =>
      page
        .locator('xpath=//span[text()="전체"]/following-sibling::span//number-flow-react')
        .first()
        .evaluate((el) => (el as unknown as { _data?: { valueAsString: string } })._data?.valueAsString),
    )
    .toBe("2");
  expect(new Set(attendanceDates)).toEqual(new Set(["2027-01-03"]));
});
