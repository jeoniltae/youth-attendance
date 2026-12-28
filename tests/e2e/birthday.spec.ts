// 생일자 E2E — /api/birthdays가 생년 없이 월·일(MM-DD)만 내려줘도 월별 명단·음력 환산이 그대로 동작하는지 (가짜 응답)

import { expect, test } from "@playwright/test";

const BIRTHDAYS = {
  students: [
    { id: "s1", grade: "1", class: "2", name: "홍길동", birthMonthDay: "03-15" },
    { id: "s2", grade: "2", class: "1", name: "김철수", birthMonthDay: "04-01" },
    { id: "s3", grade: "새친구", class: "", name: "윤새봄", birthMonthDay: "03-20" },
  ],
  // 음력 2월 1일 → 2026년 양력 3월로 환산된다
  teachers: [{ id: "t1", name: "이영희", birthMonthDay: "02-01", lunarBirthdate: true }],
};

test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date("2026-03-10T10:00:00+09:00"));
  await page.route("**/api/birthdays?*", (route) => route.fulfill({ json: BIRTHDAYS }));
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
});

test("이번 달 생일자만 월·일로 보이고 음력 교사는 환산돼 (음력) 표시", async ({ page }) => {
  await page.goto("/birthday");

  await expect(page.getByText("홍길동")).toBeVisible();
  await expect(page.getByText("3/15")).toBeVisible();
  await expect(page.getByText("김철수")).toHaveCount(0);
  await expect(page.getByText("이영희")).toBeVisible();
  await expect(page.getByText("(음력)")).toBeVisible();
});

test("새친구가 선생님 위에 보인다", async ({ page }) => {
  await page.goto("/birthday");

  await expect(page.getByText("윤새봄")).toBeVisible();
  const friend = await page.getByText("윤새봄").boundingBox();
  const teacher = await page.getByText("이영희").boundingBox();
  expect(friend!.y).toBeLessThan(teacher!.y);
});
