// 성탄절 출석체크 E2E — 12/25 앞뒤의 체크 가능 여부, 켜 둔 화면의 날짜 갱신, /history 하루 조회, /members 출석 수정

import { expect, test, type Page } from "@playwright/test";

const student = (id: string, name: string) => ({
  id, session: "오전", grade: "1", class: "1", name, phone: "", parentPhone: "", address: "",
  birthdate: "", school: "", teacher: "", notes: "", attendanceRate: "", baptism: "", gender: "",
});
const STUDENTS = [student("S1", "홍길동"), student("S2", "김철수"), student("S3", "이영희")];
const TEACHERS = [
  { id: "T1", session: "오전", team: "1학년교사", name: "박하늘", phone: "", address: "", birthdate: "", notes: "", lunarBirthdate: false },
];
// 기간 응답에는 성탄절 기록도 섞여 온다 — 화면이 주일만 세어야 한다
const ATTENDED: Record<string, string[]> = {
  "2026-12-20": ["S1", "S2"],
  "2026-12-25": ["S3"],
  "2026-12-27": ["S1"],
};

const at = (day: string, time = "11:00:00") => new Date(`${day}T${time}+09:00`);

interface Calls {
  saves: { date: string; studentId: string }[];
  statuses: (string | undefined)[];
  dates: string[];
  ranges: string[];
}

async function mockApis(page: Page): Promise<Calls> {
  const calls: Calls = { saves: [], statuses: [], dates: [], ranges: [] };
  const saved = new Set<string>();
  // 먼저 등록한 것이 마지막에 걸린다 — 아래에서 정하지 않은 API는 서버로 보내지 않는다
  await page.route("**/api/**", (route) => route.fulfill({ status: 500, json: { error: "가짜 응답 없음" } }));
  await page.route("**/api/roster?*", (route) => route.fulfill({ json: { students: STUDENTS, teachers: TEACHERS } }));
  await page.route("**/api/students?*", (route) => route.fulfill({ json: { students: STUDENTS } }));
  await page.route("**/api/teachers?*", (route) => route.fulfill({ json: { teachers: TEACHERS } }));
  await page.route("**/api/stats/member?*", (route) =>
    route.fulfill({ json: { count3m: 0, total3m: 0, count1y: 0, total1y: 0 } }),
  );
  await page.route("**/api/attendance/range?*", (route) => {
    const params = new URL(route.request().url()).searchParams;
    const [from, to] = [params.get("from")!, params.get("to")!];
    calls.ranges.push(`${from}~${to}`);
    const dates = Object.fromEntries(Object.entries(ATTENDED).filter(([d]) => d >= from && d <= to));
    return route.fulfill({ json: { dates } });
  });
  await page.route("**/api/attendance?*", (route) => {
    const date = new URL(route.request().url()).searchParams.get("date")!;
    calls.dates.push(date);
    return route.fulfill({ json: { studentIds: ATTENDED[date] ?? [] } });
  });
  await page.route("**/api/attendance", (route) => {
    const { date, studentId, status } = route.request().postDataJSON();
    calls.saves.push({ date, studentId });
    calls.statuses.push(status);
    // 관리 폼은 status 없이 보내 서버가 반전한다 — 같은 규칙을 흉내 낸다
    const key = `${date}/${studentId}`;
    const next = status ?? (saved.has(key) ? "결석" : "출석");
    if (next === "출석") saved.add(key);
    else saved.delete(key);
    return route.fulfill({ json: { status: next } });
  });
  await page.addInitScript(() => {
    sessionStorage.setItem("session_token", "e2e");
    sessionStorage.setItem("admin_token", "e2e");
  });
  return calls;
}

const card = (page: Page) => page.getByRole("button", { name: "이영희" });
// 머리의 출석일 상자 — 옆의 DATE(오늘 날짜)와 구분한다
const checkDate = (page: Page) => page.getByText("출석일", { exact: true }).locator("..");

test.describe("메인 출석체크", () => {
  for (const [today, label, open] of [
    ["2026-12-20", "2026-12-20(일)", true],
    ["2026-12-24", "2026-12-20(일)", false],
    ["2026-12-25", "2026-12-25(금)", true],
    ["2026-12-26", "2026-12-25(금)", false],
    ["2026-12-27", "2026-12-27(일)", true],
    ["2027-01-03", "2027-01-03(일)", true],
  ] as const) {
    test(`${today}에는 ${label} 출석이 ${open ? "열린다" : "잠긴다"}`, async ({ page }) => {
      await page.clock.setFixedTime(at(today));
      const calls = await mockApis(page);
      await page.goto("/");
      await expect(checkDate(page)).toContainText(label);
      if (!open) {
        await expect(card(page)).toBeDisabled();
        await expect(page.getByText(`지난 예배 출석(${label}) 조회 중`)).toBeVisible();
        return;
      }
      await expect(card(page)).toBeEnabled();
      await page.getByRole("button", { name: "박하늘" }).click();
      await expect.poll(() => calls.saves).toEqual([{ date: today, studentId: "T1" }]);
    });
  }

  for (const from of ["2026-12-20", "2026-12-25"]) {
    test(`${from}에 연 화면으로 12/27 주일에 돌아오면 새로고침 없이 열린다`, async ({ page }) => {
      await page.clock.setFixedTime(at(from));
      const calls = await mockApis(page);
      await page.goto("/");
      await expect(checkDate(page)).toContainText(from);

      // 시계만 옮기고 화면 복귀 신호를 준다 — 1분 타이머가 울리기 전에 바뀌어야 한다
      await page.clock.setFixedTime(at("2026-12-27"));
      await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
      await expect(checkDate(page)).toContainText("2026-12-27(일)", { timeout: 5_000 });
      await card(page).click();
      await expect.poll(() => calls.saves).toEqual([{ date: "2026-12-27", studentId: "S3" }]);
    });
  }

  test("인터넷이 끊겨 저장되지 않은 지난 주일 체크가 성탄절 출석으로 번지지 않는다", async ({ page, context }) => {
    await page.clock.setFixedTime(at("2026-12-20"));
    const calls = await mockApis(page);
    await page.goto("/");
    await expect(card(page)).toHaveAttribute("aria-pressed", "false");
    const teacher = page.getByRole("button", { name: "박하늘" });
    await context.setOffline(true);
    await teacher.click();
    await expect(teacher).toHaveAttribute("aria-pressed", "true");

    // 저장이 밀린 채로 성탄절이 된다
    await page.clock.setFixedTime(at("2026-12-25"));
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
    await expect(checkDate(page)).toContainText("2026-12-25(금)");
    await expect(teacher).toHaveAttribute("aria-pressed", "false");
    await teacher.click();
    await expect(teacher).toHaveAttribute("aria-pressed", "true");

    // 다시 연결되면 두 날짜의 출석이 각각 저장된다
    await context.setOffline(false);
    await expect.poll(() => calls.saves.length).toBe(2);
    expect(calls.saves).toEqual([
      { date: "2026-12-20", studentId: "T1" },
      { date: "2026-12-25", studentId: "T1" },
    ]);
    expect(calls.statuses).toEqual(["출석", "출석"]);
  });

  test("성탄절 밤에 켜 둔 화면은 자정이 지나면 1분 안에 잠긴다", async ({ page }) => {
    await page.clock.install({ time: at("2026-12-25", "23:59:00") });
    await mockApis(page);
    await page.goto("/");
    await expect(card(page)).toBeEnabled();
    await page.clock.runFor(125_000);
    await expect(card(page)).toBeDisabled();
    await expect(checkDate(page)).toContainText("2026-12-25(금)");
  });

  test("토요일 밤에 켜 둔 화면은 주일이 되면 1분 안에 열린다", async ({ page }) => {
    await page.clock.install({ time: at("2026-12-26", "23:59:00") });
    await mockApis(page);
    await page.goto("/");
    await expect(card(page)).toBeDisabled();
    await page.clock.runFor(125_000);
    await expect(checkDate(page)).toContainText("2026-12-27(일)");
    await expect(card(page)).toBeEnabled();
  });
});

test.describe("/history", () => {
  const dateSelect = (page: Page) => page.getByLabel("조회할 예배일");
  const period = (page: Page) => page.getByLabel("조회 기간");

  async function openHistory(page: Page, today = "2026-12-27") {
    await page.clock.setFixedTime(at(today));
    const calls = await mockApis(page);
    await page.goto("/history");
    await expect(dateSelect(page)).toBeVisible();
    return calls;
  }

  test("성탄절을 고르면 하루만 조회하고 기간이 1주로 잠긴다", async ({ page }) => {
    const calls = await openHistory(page);
    await period(page).selectOption("2");
    await dateSelect(page).selectOption({ label: "12-25(금)" });
    await expect(period(page)).toBeDisabled();
    await expect(period(page)).toHaveValue("1");
    await expect(page.getByText("주 평균")).toHaveCount(0);
    const hint = page.getByText("성탄절은 하루만 볼 수 있어요");
    await expect(hint).toBeVisible();
    await expect.poll(() => calls.dates.at(-1)).toBe("2026-12-25");

    await dateSelect(page).selectOption("2026-12-20");
    await expect(period(page)).toBeEnabled();
    await expect(hint).toHaveCount(0);
  });

  test("새해 첫 주일 전에는 성탄절 안내가 나오지 않는다", async ({ page }) => {
    // 볼 예배일이 없어 날짜 선택 대신 첫 주일 안내만 나온다
    await page.clock.setFixedTime(at("2027-01-02"));
    await mockApis(page);
    await page.goto("/history");
    await expect(page.getByText("올해 첫 예배 전이에요")).toBeVisible();
    await expect(page.getByText("성탄절은 하루만 볼 수 있어요")).toHaveCount(0);
  });

  test("성탄절이 낀 2주는 주일 두 번만 센다", async ({ page }) => {
    const calls = await openHistory(page);
    await period(page).selectOption("2");
    await expect.poll(() => calls.ranges.at(-1)).toBe("2026-12-20~2026-12-27");
    await expect(page.getByText("2주 평균").first()).toBeVisible();
    // 두 주일 모두 온 사람은 홍길동뿐이고, 성탄절에만 온 이영희는 결석이다
    await page.getByRole("button", { name: /^개근/ }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog).toContainText("개근 (2주 전체 출석)");
    await expect(dialog).toContainText("홍길동");
    await expect(dialog).not.toContainText("이영희");
  });

  test("화살표로 성탄절을 지나가도 4주 선택이 남는다", async ({ page }) => {
    await openHistory(page);
    await period(page).selectOption("4");
    const previous = page.getByRole("button", { name: "이전 예배일" });
    await previous.click();
    await expect(dateSelect(page)).toHaveValue("2026-12-25");
    await expect(period(page)).toHaveValue("1");
    await previous.click();
    await expect(dateSelect(page)).toHaveValue("2026-12-20");
    await expect(period(page)).toHaveValue("4");
    await expect(period(page)).toBeEnabled();
  });

  test("맞춤 기간의 날짜 목록에는 주일만 있다", async ({ page }) => {
    await openHistory(page);
    await expect(dateSelect(page).locator("option", { hasText: "12-25(금)" })).toHaveCount(1);
    await period(page).selectOption("custom");
    for (const label of ["조회 시작일", "조회 종료일"]) {
      const options = page.getByLabel(label).locator("option");
      await expect(options.filter({ hasText: "12-27(일)" })).toHaveCount(1);
      await expect(options.filter({ hasText: "12-25" })).toHaveCount(0);
    }
  });

  test("성탄절 당일에 열면 그날이 먼저 보인다", async ({ page }) => {
    const calls = await openHistory(page, "2026-12-25");
    await expect(dateSelect(page)).toHaveValue("2026-12-25");
    await expect(period(page)).toBeDisabled();
    await expect.poll(() => calls.dates.at(-1)).toBe("2026-12-25");
  });
});

test.describe("/members", () => {
  for (const [kind, name, id] of [["학생", "홍길동", "S1"], ["교사", "박하늘", "T1"]] as const) {
    test(`${kind} 수정 창에서 성탄절 출석을 추가하고 취소한다`, async ({ page }) => {
      await page.clock.setFixedTime(at("2026-12-27"));
      const calls = await mockApis(page);
      await page.goto("/members");
      await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
      const dialog = page.getByRole("dialog");
      const date = dialog.getByLabel("예배일");
      await expect(date).toHaveValue("2026-12-27");
      await date.selectOption({ label: "2026-12-25(금)" });
      await dialog.getByRole("button", { name: "출석 추가" }).click();
      await expect(dialog.getByRole("button", { name: "추가됨 ✓" })).toBeVisible();
      await expect(dialog.getByRole("button", { name: "출석 추가" })).toBeVisible();
      await dialog.getByRole("button", { name: "출석 취소" }).click();
      await expect(dialog.getByRole("button", { name: "취소됨 ✓" })).toBeVisible();
      expect(calls.saves).toEqual([
        { date: "2026-12-25", studentId: id },
        { date: "2026-12-25", studentId: id },
      ]);
    });
  }

  test("성탄절 다음 날 머리 날짜가 메인과 같다", async ({ page }) => {
    await page.clock.setFixedTime(at("2026-12-26"));
    await mockApis(page);
    await page.goto("/members");
    await expect(checkDate(page)).toContainText("2026-12-25(금)");
  });
});
