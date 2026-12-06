// 반별 담임·부담임 E2E — 교사 저장 검증(400은 시트 접근 전이라 실시트에 닿지 않는다), 메인 반 머리 칩, 교사 팝업 입력

import { expect, test, type Page } from "@playwright/test";

const student = (id: string, cls: string, name: string) => ({
  id, session: "오전", grade: "1", class: cls, name, phone: "", parentPhone: "", address: "",
  birthdate: "", school: "", teacher: "", notes: "", attendanceRate: "", baptism: "", gender: "",
});
const teacher = (id: string, name: string, homeroom?: { homeroomClass: string; homeroomRole: string }) => ({
  id, session: "오전", team: "1학년교사", name, phone: "", address: "", birthdate: "", notes: "",
  lunarBirthdate: false, ...homeroom,
});

// 1-1반: 담임+부담임 / 1-2반: 담임만 / 1-3반: 배정 없음. 강구름은 반 배정 필드 자체가 없는 응답(헤더 추가 전)
const ROSTER = {
  students: [student("S1", "1", "홍길동"), student("S2", "2", "김철수"), student("S3", "3", "이영희")],
  teachers: [
    teacher("T1", "박하늘", { homeroomClass: "1", homeroomRole: "담임" }),
    teacher("T2", "최바다", { homeroomClass: "1", homeroomRole: "부담임" }),
    teacher("T3", "정나무", { homeroomClass: "2", homeroomRole: "담임" }),
    teacher("T4", "강구름"),
  ],
};

async function openMain(page: Page) {
  await page.route("**/api/roster?*", (route) => route.fulfill({ json: ROSTER }));
  await page.route("**/api/attendance?*", (route) => route.fulfill({ json: { studentIds: [] } }));
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
  await page.goto("/");
  await expect(page.getByRole("button", { name: "홍길동" })).toBeVisible();
}

// 반 머리 = 반 제목과 칩을 담은 줄
const classHead = (page: Page, label: string) =>
  page.getByRole("heading", { name: label, exact: true }).locator("..");

test.describe("메인 반 머리 담임·부담임 칩", () => {
  test("담임과 부담임이 있으면 두 칩을 보여 준다", async ({ page }) => {
    await openMain(page);
    const head = classHead(page, "1-1반");
    await expect(head).toContainText("담임 박하늘");
    await expect(head).toContainText("부담임 최바다");
  });

  test("부담임이 없으면 '부담임 없음' 칩을 보여 준다", async ({ page }) => {
    await openMain(page);
    const head = classHead(page, "1-2반");
    await expect(head).toContainText("담임 정나무");
    await expect(head).toContainText("부담임 없음");
  });

  test("배정이 없는 반과 필드가 없는 교사는 칩 없이 그대로 보인다", async ({ page }) => {
    await openMain(page);
    await expect(classHead(page, "1-3반")).not.toContainText("담임");
    await expect(page.getByRole("button", { name: "강구름" })).toBeVisible();
  });

  test("휴대폰 폭에서 반 머리가 가로로 넘치지 않는다", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openMain(page);
    await expect(classHead(page, "1-1반")).toContainText("부담임 최바다");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});

const TEACHER_BODY = {
  session: "오전",
  team: "1학년교사",
  name: "홍길동",
  phone: "",
  address: "",
  birthdate: "",
  notes: "",
  lunarBirthdate: false,
};

test.describe("교사 저장 검증", () => {
  test("허용 밖 역할이면 400", async ({ request }) => {
    const res = await request.put("/api/teachers/T-0000-000", {
      data: { ...TEACHER_BODY, homeroomClass: "2", homeroomRole: "반장" },
    });
    expect(res.status()).toBe(400);
  });

  test("반 번호가 1~2자리 숫자가 아니면 400", async ({ request }) => {
    const res = await request.post("/api/teachers", {
      data: { ...TEACHER_BODY, homeroomClass: "2반", homeroomRole: "담임" },
    });
    expect(res.status()).toBe(400);
  });

  // 학년교사가 아니면 반 배정은 어차피 비워지므로 역할 값을 따지지 않는다 — 검증을 지나 시트 접근(무효 자격증명 → 500)까지 간다
  test("학년교사가 아닌 팀은 역할 값이 이상해도 400이 아니다", async ({ request }) => {
    const res = await request.put("/api/teachers/T-0000-000", {
      data: { ...TEACHER_BODY, team: "총무팀", homeroomClass: "", homeroomRole: "반장" },
    });
    expect(res.status()).not.toBe(400);
  });

  test("반이 있는데 역할이 비면 400", async ({ request }) => {
    const res = await request.post("/api/teachers", {
      data: { ...TEACHER_BODY, homeroomClass: "2", homeroomRole: "" },
    });
    expect(res.status()).toBe(400);
  });
});

// /members — 관리자 게이트 통과 후 1학년교사 팝업. 저장 PUT은 가로채 본문만 확인한다
async function openTeacherForm(page: Page, saveStatus = 200) {
  await page.route("**/api/students?*", (route) => route.fulfill({ json: { students: ROSTER.students } }));
  await page.route("**/api/teachers?*", (route) => route.fulfill({ json: { teachers: ROSTER.teachers } }));
  await page.route("**/api/stats/member?*", (route) =>
    route.fulfill({ json: { count3m: 0, total3m: 0, count1y: 0, total1y: 0 } }),
  );
  const saved: Record<string, unknown>[] = [];
  await page.route("**/api/teachers/*", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    const body = route.request().postDataJSON();
    saved.push(body);
    if (saveStatus !== 200) {
      return route.fulfill({ status: saveStatus, json: { error: "시트에 Class·Role 헤더가 없어 반 배정을 저장할 수 없습니다" } });
    }
    await route.fulfill({ json: { teacher: { id: "T4", ...body } } });
  });
  await page.addInitScript(() => sessionStorage.setItem("admin_token", "e2e"));
  await page.goto("/members");
  await page.getByRole("button", { name: "강구름" }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  return saved;
}

test.describe("교사 팝업 담당 반·역할", () => {
  test("반과 역할을 고르면 저장 본문에 실린다", async ({ page }) => {
    const saved = await openTeacherForm(page);
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("담당 반").selectOption("2");
    await expect(dialog.getByLabel("역할")).toHaveValue("담임");
    await dialog.getByLabel("역할").selectOption("부담임");
    await dialog.getByRole("button", { name: "수정 완료" }).click();
    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0]).toMatchObject({ homeroomClass: "2", homeroomRole: "부담임" });
  });

  test("저장이 거절되면 서버가 준 이유를 알리고 팝업을 열어 둔다", async ({ page }) => {
    await openTeacherForm(page, 409);
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("담당 반").selectOption("2");
    const alertShown = page.waitForEvent("dialog");
    await dialog.getByRole("button", { name: "수정 완료" }).click();
    const alert = await alertShown;
    expect(alert.message()).toContain("헤더가 없어");
    await alert.dismiss();
    await expect(dialog).toBeVisible();
  });

  test("학년교사가 아닌 팀으로 바꾸면 두 칸이 사라지고 빈 값으로 저장된다", async ({ page }) => {
    const saved = await openTeacherForm(page);
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("담당 반").selectOption("1");
    await dialog.getByLabel("팀").selectOption("총무팀");
    await expect(dialog.getByLabel("담당 반")).toHaveCount(0);
    await expect(dialog.getByLabel("역할")).toHaveCount(0);
    await dialog.getByRole("button", { name: "수정 완료" }).click();
    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0]).toMatchObject({ team: "총무팀", homeroomClass: "", homeroomRole: "" });
  });
});
