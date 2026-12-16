// 장결자 E2E — 더미 명단 가짜 응답, 서버·시트에 닿지 않는다

import { expect, test, type Page } from "@playwright/test";

// 일요일 예배 시간 — 메인에서 체크할 수 있는 날
const SUNDAY_SERVICE = new Date("2026-12-13T11:00:00+09:00");

const ROSTER = [
  { id: "s-1", session: "오전", grade: "1", class: "1", name: "홍길동" },
  { id: "s-2", session: "오전", grade: "1", class: "1", name: "박민수" },
  { id: "s-3", session: "오전", grade: "새친구", class: "", name: "이영희" },
];
const ABSENTEES = [
  { id: "a-1", session: "오전", grade: "1", class: "1", name: "장예린", absentSince: "2026-12-13" },
  { id: "a-2", session: "오전", grade: "2", class: "", name: "장하늘", absentSince: "2026-10-18" },
  { id: "a-3", session: "오전", grade: "새친구", class: "", name: "장보라", absentSince: "2026-10-18" },
];

async function setupMain(page: Page, students: object[], attended: string[] = []) {
  const state = new Set(attended);
  await page.clock.setFixedTime(SUNDAY_SERVICE);
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
  await page.route("**/api/roster?*", (route) => route.fulfill({ json: { students, teachers: [] } }));
  await page.route("**/api/attendance?*", (route) => route.fulfill({ json: { studentIds: [...state] } }));
  await page.route("**/api/attendance", async (route) => {
    const { studentId, status } = route.request().postDataJSON() as { studentId: string; status: string };
    if (status === "출석") state.add(studentId);
    else state.delete(studentId);
    await route.fulfill({ json: { status } });
  });
}

test.describe("메인 출석체크", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

  const overlay = (page: Page) => page.getByRole("dialog", { name: "이름 검색" });
  const openSearch = (page: Page) => page.getByRole("button", { name: "이름 검색 열기" }).tap();

  test("장결자는 명단·확인 필요·전체 인원에 없고, 장결자가 없을 때와 숫자가 같다", async ({ page }) => {
    await setupMain(page, [...ROSTER, ...ABSENTEES], ["s-1"]);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "홍길동" })).toBeVisible();
    for (const { name } of ABSENTEES) await expect(page.getByRole("button", { name })).toHaveCount(0);
    await expect(page.getByText("확인 필요")).toHaveCount(0);
    await openSearch(page);
    await expect(overlay(page).getByText("1 / 3")).toBeVisible();
  });

  test("이름 검색에는 장결 표시 없이 학년·반만 나오고, 체크하면 전체와 출석이 함께 늘고 준다", async ({ page }) => {
    await setupMain(page, [...ROSTER, ...ABSENTEES], ["s-1"]);
    await page.goto("/");
    await openSearch(page);
    await overlay(page).getByRole("textbox").fill("장");

    const rows = overlay(page).getByRole("listitem");
    await expect(rows).toHaveCount(3);
    await expect(rows.filter({ hasText: "장예린" }).locator("small")).toHaveText("1학년 1반");
    await expect(rows.filter({ hasText: "장하늘" }).locator("small")).toHaveText("2학년");
    await expect(rows.filter({ hasText: "장보라" }).locator("small")).toHaveText("새친구");
    await expect(page.getByText("장결")).toHaveCount(0);

    await rows.filter({ hasText: "장하늘" }).getByRole("button").tap();
    await expect(overlay(page).getByText("2 / 4")).toBeVisible();
    await overlay(page).getByRole("button", { name: "장하늘 출석 취소" }).tap();
    await expect(overlay(page).getByText("1 / 3")).toBeVisible();
  });
});

test.describe("출석현황", () => {
  const PEOPLE = [
    { id: "s-1", session: "오전", grade: "1", class: "1", name: "홍길동" },
    { id: "s-2", session: "오전", grade: "1", class: "1", name: "박민수" },
    { id: "s-3", session: "오전", grade: "1", class: "2", name: "이영희" },
  ];
  const TEACHER = { id: "t-1", session: "오전", team: "총무팀", name: "박하늘", homeroomClass: "", homeroomRole: "" };
  const DATES: Record<string, string[]> = {
    "2026-12-06": ["s-1", "s-2", "t-1"],
    "2026-12-13": ["s-1", "s-3"],
    "2026-12-20": ["s-1", "s-2"],
    "2026-12-27": ["s-1"],
  };

  async function openHistory(page: Page, students: object[], dates = DATES) {
    await page.clock.setFixedTime(new Date("2026-12-27T11:00:00+09:00"));
    await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
    await page.route("**/api/roster?*", (route) => route.fulfill({ json: { students, teachers: [TEACHER] } }));
    await page.route("**/api/attendance/range?*", (route) => route.fulfill({ json: { dates } }));
    await page.route("**/api/attendance?*", (route) =>
      route.fulfill({ json: { studentIds: dates[new URL(route.request().url()).searchParams.get("date")!] ?? [] } }),
    );
    await page.goto("/history");
  }
  const chart = (page: Page, title: string) =>
    page.locator("section").filter({ has: page.getByRole("heading", { name: title, exact: true }) });
  const show4Weeks = (page: Page) => page.getByLabel("조회 기간").selectOption("4");

  // 장결 기능을 넣기 전 코드로 통과한 값 — 장결자가 없으면 계속 같아야 한다
  test("장결자가 없으면 4주 평균·차트·명단 인원이 고치기 전과 같다", async ({ page }) => {
    await openHistory(page, PEOPLE);
    await show4Weeks(page);
    await expect(chart(page, "1학년")).toContainText("1.8 / 3");
    await expect(chart(page, "1학년").locator("svg")).toContainText("1.5/2");
    await expect(chart(page, "1학년").locator("svg")).toContainText("0.3/1");
    await expect(page.getByText("명단 4명 기준")).toBeVisible();
    await expect(page.getByRole("button", { name: /^개근 1/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^부분 출석 3/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^결석 0/ })).toBeVisible();
  });

  test("기간 중간에 장결이 된 학생은 지정 전 주의 인원에만 들어가고 네 명단에는 없다", async ({ page }) => {
    const absentee = { id: "a-1", session: "오전", grade: "1", class: "1", name: "장예린", absentSince: "2026-12-20" };
    await openHistory(page, [...PEOPLE, absentee], { ...DATES, "2026-12-06": [...DATES["2026-12-06"], "a-1"] });
    await show4Weeks(page);
    // 1학년 3명 × 4주 + 장결자 2주 = 14 → 3.5명
    await expect(chart(page, "1학년")).toContainText("2.0 / 3.5");
    await expect(chart(page, "1학년").locator("svg")).toContainText("1.8/2.5");
    await expect(page.getByRole("button", { name: /^개근 1/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^부분 출석 3/ })).toBeVisible();
    await expect(page.getByRole("button", { name: /^결석 0/ })).toBeVisible();
    for (const open of [/^개근/, /^부분 출석/, /^1-1반 명단 보기/]) {
      await page.getByRole("button", { name: open }).click();
      await expect(page.getByRole("dialog")).toBeVisible();
      await expect(page.getByRole("dialog")).not.toContainText("장예린");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("dialog")).toHaveCount(0);
    }
  });

  test("하루 보기에서 출석한 장결자는 그날 명단에 나오고, 인원이 메인과 같다", async ({ page }) => {
    const absentees = [
      { id: "a-2", session: "오전", grade: "2", class: "", name: "장하늘", absentSince: "2026-10-18" },
      { id: "a-3", session: "오전", grade: "3", class: "1", name: "장보라", absentSince: "2026-12-27" },
    ];
    await openHistory(page, [...PEOPLE, ...absentees], { ...DATES, "2026-12-27": ["s-1", "a-2"] });
    await expect(chart(page, "2학년")).toContainText("1 / 1");
    await expect(chart(page, "3학년")).toHaveCount(0);
    await expect(page.getByText("확인 필요")).toHaveCount(0);
    await page.getByRole("button", { name: "반 미배정 명단 보기" }).click();
    await expect(page.getByRole("dialog")).toContainText("장하늘");
    await page.keyboard.press("Escape");

    // 굴러가는 숫자는 글자로 읽을 수 없어, 요약 칸 라벨 옆 컴포넌트가 가진 값을 본다
    const valueOf = (label: string) =>
      page
        .locator(`xpath=//span[text()="${label}"]/following-sibling::span//number-flow-react`)
        .first()
        .evaluate((el) => (el as unknown as { _data?: { valueAsString: string } })._data?.valueAsString);
    const totalAndAttended = async () => [await valueOf("전체"), await valueOf("출석")];
    // 명단 3명 + 교사 1명 + 출석한 장결자 1명
    await expect.poll(totalAndAttended).toEqual(["5", "2"]);
    await page.goto("/");
    await expect.poll(totalAndAttended).toEqual(["5", "2"]);
  });
});
