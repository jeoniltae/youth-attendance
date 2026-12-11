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

// 출석 기록이 하나도 없는 응답 (새 연도 시트를 만든 직후 첫 주일 전)
const EMPTY_RATES = { ...RATES, total1y: 0, rates: {} };

async function openRegistry(page: Page, rates: "ok" | "fail" | "empty" = "ok") {
  await page.route("**/api/registry?*", (route) => route.fulfill({ json: ROSTER }));
  await page.route("**/api/stats/rates*", (route) =>
    rates === "fail"
      ? route.fulfill({ status: 500, json: { error: "e2e" } })
      : route.fulfill({ json: rates === "empty" ? EMPTY_RATES : RATES }),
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

test.describe("REVIEW 수정", () => {
  // 목사님 요청(2026-12-09) — 기록이 없으면 '—'가 아니라 장결이 맞다. 새친구는 그대로 새친구
  test("출석 기록이 하나도 없으면 학년 학생은 모두 장결로 보인다", async ({ page }) => {
    await openRegistry(page, "empty");
    await expect(await gradeCell(page, "가학생")).toHaveText("장결");
    await expect(await gradeCell(page, "사학생")).toHaveText("장결");
    await expect(await gradeCell(page, NEW_FAMILY)).toHaveText("새친구");
  });

  test("출석률이 없으면 출석등급 정렬 버튼이 없다", async ({ page }) => {
    await openRegistry(page, "fail");
    await expect(await gradeCell(page, "가학생")).toHaveText("—");
    await expect(page.locator("thead th", { hasText: "출석등급" }).getByRole("button")).toHaveCount(0);
  });

  test("같은 등급 안에서는 출석률이 높은 순이다", async ({ page }) => {
    await openRegistry(page);
    await expect(await gradeCell(page, "가학생")).toHaveText("장결");
    const nameIdx = await columnIndex(page, "이름");
    const names = () => page.locator("tbody tr").locator(`td:nth-child(${nameIdx + 1})`).allInnerTexts();
    await page.getByRole("button", { name: "출석등급" }).click();
    // 상(100·82) → 중(81·22) → 하(21·1) → 장결 → 새친구
    await expect.poll(names).toEqual(["사학생", "바학생", "마학생", "라학생", "다학생", "나학생", "가학생", "아새친"]);
  });

  // code-review(2026-12-09) — 내림차순에서도 같은 등급 안은 출석률 높은 순(TanStack이 비교 결과 전체를 뒤집던 문제)
  test("내림차순에서도 같은 등급 안에서는 출석률이 높은 순이다", async ({ page }) => {
    await openRegistry(page);
    await expect(await gradeCell(page, "가학생")).toHaveText("장결");
    const nameIdx = await columnIndex(page, "이름");
    const names = () => page.locator("tbody tr").locator(`td:nth-child(${nameIdx + 1})`).allInnerTexts();
    await page.getByRole("button", { name: "출석등급" }).click();
    await page.getByRole("button", { name: "출석등급" }).click();
    // 새친구 → 장결 → 하(21·1) → 중(81·22) → 상(100·82)
    await expect.poll(names).toEqual(["아새친", "가학생", "다학생", "나학생", "마학생", "라학생", "사학생", "바학생"]);
  });
});
