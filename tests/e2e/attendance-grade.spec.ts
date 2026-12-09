// 교적부 출석등급 E2E — 경계값·새친구 예외·출석률 없을 때·정렬·컬럼 위치·막대 색 (/api/*는 가짜 응답, 더미 이름만)

import { expect, test, type Page } from "@playwright/test";

const student = (id: string, name: string, grade = "1") => ({
  id, session: "오전", grade, class: grade === "새친구" ? "" : "1", name, phone: "", parentPhone: "",
  address: "", birthdate: "", school: "", teacher: "", notes: "", attendanceRate: "", baptism: "", gender: "",
});

// 이름 → [출석률, 기대 등급]. 경계 0·1·21·22·81·82·100%
const CASES: [string, number, string][] = [
  ["가학생", 0, "장결"],
  ["나학생", 1, "하"],
  ["다학생", 21, "하"],
  ["라학생", 22, "중"],
  ["마학생", 81, "중"],
  ["바학생", 82, "상"],
  ["사학생", 100, "상"],
];
const NEW_FAMILY = "아새친";

const ROSTER = {
  students: [
    ...CASES.map(([name], i) => student(`S${i}`, name)),
    student("S9", NEW_FAMILY, "새친구"),
  ],
  teachers: [],
};
const RATES = {
  total1y: 49,
  rates: { ...Object.fromEntries(CASES.map(([, rate], i) => [`S${i}`, rate])), S9: 100 },
  firstHalf: { total: 26, counts: {} },
  secondHalf: { total: 26, counts: {} },
};

async function openRegistry(page: Page, rates: "ok" | "fail" = "ok") {
  await page.route("**/api/roster?*", (route) => route.fulfill({ json: ROSTER }));
  await page.route("**/api/stats/rates*", (route) =>
    rates === "ok" ? route.fulfill({ json: RATES }) : route.fulfill({ status: 500, json: { error: "e2e" } }),
  );
  await page.addInitScript(() => sessionStorage.setItem("registry_token", "e2e"));
  await page.goto("/registry");
  await expect(page.getByRole("cell", { name: "가학생" })).toBeVisible();
}

async function columnIndex(page: Page, header: string) {
  const headers = (await page.locator("thead th").allInnerTexts()).map((t) => t.trim());
  return headers.indexOf(header);
}

const rowOf = (page: Page, name: string) =>
  page.locator("tbody tr").filter({ has: page.getByRole("cell", { name, exact: true }) });

async function gradeCell(page: Page, name: string) {
  return rowOf(page, name).locator("td").nth(await columnIndex(page, "출석등급"));
}

test("출석등급은 출석률(1년기준) 바로 뒤에 있다", async ({ page }) => {
  await openRegistry(page);
  const rateIdx = await columnIndex(page, "출석률(1년기준)");
  expect(rateIdx).toBeGreaterThan(0);
  expect(await columnIndex(page, "출석등급")).toBe(rateIdx + 1);
});

test("경계값 출석률이 기준대로 등급이 된다", async ({ page }) => {
  await openRegistry(page);
  for (const [name, , grade] of CASES) {
    await expect(await gradeCell(page, name), `${name}`).toHaveText(grade);
  }
});

test("학년이 새친구면 출석률과 상관없이 새친구로 보인다", async ({ page }) => {
  await openRegistry(page);
  await expect(await gradeCell(page, NEW_FAMILY)).toHaveText("새친구");
});

test("출석률 응답이 실패하면 등급은 —로 보인다", async ({ page }) => {
  await openRegistry(page, "fail");
  await expect(await gradeCell(page, "가학생")).toHaveText("—");
  await expect(await gradeCell(page, NEW_FAMILY)).toHaveText("—");
});

test("출석등급 정렬은 상 → 중 → 하 → 장결 → 새친구, 다시 누르면 반대", async ({ page }) => {
  await openRegistry(page);
  await expect(await gradeCell(page, "가학생")).toHaveText("장결");
  const idx = await columnIndex(page, "출석등급");
  const grades = () => page.locator("tbody tr").locator(`td:nth-child(${idx + 1})`).allInnerTexts();
  const order = ["상", "상", "중", "중", "하", "하", "장결", "새친구"];

  await page.getByRole("button", { name: "출석등급" }).click();
  await expect.poll(grades).toEqual(order);
  await page.getByRole("button", { name: "출석등급" }).click();
  await expect.poll(grades).toEqual([...order].reverse());
});

test("출석률 막대 색이 등급 경계(82·22)와 같다", async ({ page }) => {
  await openRegistry(page);
  const rateIdx = await columnIndex(page, "출석률(1년기준)");
  const bar = (name: string) => rowOf(page, name).locator("td").nth(rateIdx).locator("span.rounded-full span");
  await expect(bar("바학생")).toHaveClass(/bg-teal/); // 82
  await expect(bar("마학생")).toHaveClass(/bg-gold/); // 81
  await expect(bar("라학생")).toHaveClass(/bg-gold/); // 22
  await expect(bar("다학생")).toHaveClass(/bg-stamp/); // 21
});
