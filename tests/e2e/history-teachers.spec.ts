// 출석현황 선생님 포함 체크박스 E2E — 더미 명단 가짜 응답, 서버·시트에 닿지 않는다

import { expect, test, type Page } from "@playwright/test";

const STUDENTS = [
  { id: "s-1", session: "오전", grade: "1", class: "1", name: "홍길동" },
  { id: "s-2", session: "오전", grade: "1", class: "1", name: "박민수" },
  { id: "s-3", session: "오전", grade: "1", class: "2", name: "이영희" },
];
const TEACHERS = [
  { id: "t-1", session: "오전", team: "총무팀", name: "박하늘", homeroomClass: "", homeroomRole: "" },
  { id: "t-2", session: "오전", team: "1학년교사", name: "최바다", homeroomClass: "1", homeroomRole: "담임" },
];
// 12/6은 선생님만 기록된 주 — 학생 기준으로는 예배가 없던 주다
const DATES: Record<string, string[]> = {
  "2026-12-06": ["t-1"],
  "2026-12-13": ["s-1", "s-3", "t-1"],
  "2026-12-20": ["s-1", "s-2"],
  "2026-12-27": ["s-1", "t-1"],
};

async function openHistory(page: Page) {
  await page.clock.setFixedTime(new Date("2026-12-27T11:00:00+09:00"));
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
  await page.route("**/api/roster?*", (route) =>
    route.fulfill({ json: { students: STUDENTS, teachers: TEACHERS } }),
  );
  await page.route("**/api/attendance/range?*", (route) => route.fulfill({ json: { dates: DATES } }));
  await page.route("**/api/attendance?*", (route) =>
    route.fulfill({ json: { studentIds: DATES[new URL(route.request().url()).searchParams.get("date")!] ?? [] } }),
  );
  await page.goto("/history");
}

const checkbox = (page: Page) => page.getByRole("checkbox", { name: "선생님 포함" });
const chart = (page: Page, title: string) =>
  page.locator("section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
const show4Weeks = (page: Page) => page.getByLabel("조회 기간").selectOption("4");

// 굴러가는 숫자는 글자로 읽을 수 없어, 요약 칸 라벨 옆 컴포넌트가 가진 값을 본다
const valueOf = (page: Page, label: string) =>
  page
    .locator(`xpath=//span[text()="${label}"]/following-sibling::span//number-flow-react`)
    .first()
    .evaluate((el) => (el as unknown as { _data?: { valueAsString: string } })._data?.valueAsString);
const totalAndAttended = (page: Page) => async () => [await valueOf(page, "전체"), await valueOf(page, "출석")];

test.describe("1주 조회", () => {
  test("처음에는 선생님 포함이 체크되어 있고 선생님이 인원·카드에 들어간다", async ({ page }) => {
    await openHistory(page);
    await expect(checkbox(page)).toBeChecked();
    await expect(chart(page, "선생님")).toBeVisible();
    await expect.poll(totalAndAttended(page)).toEqual(["5", "2"]);
  });

  test("체크를 풀면 학생만 세고 선생님 카드가 사라진다", async ({ page }) => {
    await openHistory(page);
    await expect(chart(page, "선생님")).toBeVisible();
    await expect(page.getByText("해당 반·교사 명단 확인이 가능합니다")).toBeVisible();
    await checkbox(page).uncheck();
    await expect(chart(page, "선생님")).toHaveCount(0);
    await expect(chart(page, "1학년")).toBeVisible();
    await expect.poll(totalAndAttended(page)).toEqual(["3", "1"]);
    // 선생님 카드가 없으니 안내에서도 교사 명단을 말하지 않는다
    await expect(page.getByText("해당 반 명단 확인이 가능합니다")).toBeVisible();
    await expect(page.getByText("반·교사 명단")).toHaveCount(0);
  });

  test("해제 상태는 예배·날짜를 바꿔도 유지되고, 다시 들어오면 포함으로 돌아온다", async ({ page }) => {
    await openHistory(page);
    await checkbox(page).uncheck();
    await page.getByRole("button", { name: "오후" }).click();
    await expect(checkbox(page)).not.toBeChecked();
    await page.getByRole("button", { name: "이전 예배일" }).click();
    await expect(checkbox(page)).not.toBeChecked();
    await expect(chart(page, "선생님")).toHaveCount(0);

    await page.goto("/history");
    await expect(checkbox(page)).toBeChecked();
  });
});

test.describe("기간 조회", () => {
  test("포함이면 선생님만 기록된 주도 예배 주로 센다", async ({ page }) => {
    await openHistory(page);
    await show4Weeks(page);
    await expect(page.getByText("4주 중 4주 예배")).toBeVisible();
    await expect(page.getByText("명단 5명 기준")).toBeVisible();
  });

  test("체크를 풀면 배지·추이·예배 주 수가 학생 기준이 된다", async ({ page }) => {
    await openHistory(page);
    await show4Weeks(page);
    await checkbox(page).uncheck();

    // 학생 기록이 있는 주는 12/13·12/20·12/27 세 주
    await expect(page.getByText("4주 중 3주 예배")).toBeVisible();
    await expect(page.getByText("명단 3명 기준")).toBeVisible();
    // 홍길동 3/3 개근, 박민수·이영희 1/3 부분 출석 — 합이 학생 수와 같다
    await expect(page.getByRole("button", { name: /^개근 1/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^부분 출석 2/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^결석 0/ })).toBeVisible();

    await page.getByRole("button", { name: /^부분 출석/ }).click();
    await expect(page.getByRole("dialog")).toContainText("박민수");
    await expect(page.getByRole("dialog")).not.toContainText("박하늘");
    await expect(page.getByRole("dialog")).not.toContainText("최바다");
  });
});
