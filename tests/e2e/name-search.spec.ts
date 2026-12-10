// 메인 이름 검색 오버레이 E2E — 더미 명단 가짜 응답, 터치 기기·데스크톱 두 프로필

import { expect, test, type Page } from "@playwright/test";

// 메인은 오늘이 일요일일 때만 체크할 수 있다 — 브라우저 시계를 일요일 예배 시간으로 고정
const SUNDAY_SERVICE = new Date("2026-11-08T11:00:00+09:00");

const STUDENT_BASE = {
  session: "오전",
  phone: "010-0000-0000",
  parentPhone: "010-0000-0000",
  address: "",
  birthdate: "",
  school: "",
  teacher: "",
  notes: "",
  attendanceRate: "",
  baptism: "",
  gender: "",
};
const TEACHER_BASE = {
  session: "오전",
  phone: "010-0000-0000",
  address: "",
  birthdate: "",
  notes: "",
  lunarBirthdate: false,
  homeroomClass: "",
  homeroomRole: "",
};

const STUDENTS = [
  { id: "s-1", grade: "1", class: "1", name: "홍길동" },
  { id: "s-2", grade: "1", class: "1", name: "박민수" },
  { id: "s-3", grade: "1", class: "2", name: "김민지" },
  { id: "s-4", grade: "1", class: "2", name: "장예린" },
  { id: "s-5", grade: "2", class: "1", name: "이영희" },
  { id: "s-6", grade: "3", class: "1", name: "김민준" },
  { id: "s-7", grade: "새친구", class: "", name: "이영희" },
].map((s) => ({ ...STUDENT_BASE, ...s }));

const TEACHERS = [{ id: "t-1", team: "총무팀", name: "강민서" }].map((t) => ({ ...TEACHER_BASE, ...t }));

async function setup(page: Page, attended: string[] = ["s-3"]) {
  await page.clock.setFixedTime(SUNDAY_SERVICE);
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
  await page.route("**/api/roster?*", (route) =>
    route.fulfill({ json: { students: STUDENTS, teachers: TEACHERS } }),
  );
  await page.route("**/api/attendance?*", (route) => route.fulfill({ json: { studentIds: attended } }));
}

const launcher = (page: Page) => page.getByRole("button", { name: "이름 검색 열기" });
const overlay = (page: Page) => page.getByRole("dialog", { name: "이름 검색" });
const searchInput = (page: Page) => overlay(page).getByRole("textbox", { name: "이름 검색" });

test.describe("터치 기기", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

  test("에뮬레이션이 터치 기기(pointer: coarse)로 잡힌다", async ({ page }) => {
    await setup(page);
    await page.goto("/");
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
  });

  test("열기 바를 누르면 오버레이가 열리고 입력칸에 포커스가 간다", async ({ page }) => {
    await setup(page);
    await page.goto("/");
    await expect(overlay(page)).toBeHidden();

    await launcher(page).tap();
    await expect(overlay(page)).toBeVisible();
    await expect(searchInput(page)).toBeFocused();
    await expect(overlay(page).getByText("이름이나 초성을 입력하세요")).toBeVisible();
    await expect(overlay(page).getByText("1 / 8")).toBeVisible();

    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();
    await expect(overlay(page)).toBeHidden();
  });

  test("닫힌 오버레이가 메인 카드 탭을 가로채지 않는다", async ({ page }) => {
    await setup(page, []);
    let saved = 0;
    await page.route("**/api/attendance", async (route) => {
      if (route.request().method() !== "POST") return route.fallback();
      saved++;
      await route.fulfill({ json: { ok: true } });
    });
    await page.goto("/");
    await launcher(page).tap();
    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();

    const card = page.getByRole("button", { name: "박민수", exact: true });
    await card.tap();
    await expect(card).toHaveAttribute("aria-pressed", "true");
    expect(saved).toBe(1);
  });
});

test.describe("데스크톱", () => {
  test.use({ viewport: { width: 1280, height: 800 } });

  test("마우스 기기에서는 열기 바가 보이지 않는다", async ({ page }) => {
    await setup(page);
    await page.goto("/");
    await expect(page.getByRole("button", { name: "홍길동", exact: true })).toBeVisible();
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(false);
    await expect(launcher(page)).toBeHidden();
  });
});

test("인증이 풀린 채 다른 화면을 거쳐 메인에 오면 검색 오버레이·열기 바가 없다", async ({ page }) => {
  await setup(page);
  await page.goto("/");
  await expect(page.getByRole("button", { name: "홍길동", exact: true })).toBeVisible();

  // 명단 캐시가 남은 상태에서 인증만 지우고 다른 화면을 거쳐 돌아온다
  await page.evaluate(() => sessionStorage.removeItem("session_token"));
  const push = (target: string) =>
    page.evaluate((t) => {
      (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(t);
    }, target);
  await push("/birthday");
  await expect(page).toHaveURL("/birthday");
  await push("/");
  await expect(page).toHaveURL("/");

  await expect(page.getByRole("button", { name: "입장" })).toBeVisible();
  await expect(launcher(page)).toHaveCount(0);
  await expect(page.locator('[role="dialog"][aria-label="이름 검색"]')).toHaveCount(0);
});
