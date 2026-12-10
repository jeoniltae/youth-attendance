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

// 가짜 서버의 출석 상태 — 토글 POST가 바꾸고 GET이 돌려준다 (토글 뒤 재조회가 실제처럼 반영되도록)
const attendedByPage = new WeakMap<Page, Set<string>>();

async function setup(page: Page, attended: string[] = ["s-3"]) {
  const state = new Set(attended);
  attendedByPage.set(page, state);
  await page.clock.setFixedTime(SUNDAY_SERVICE);
  await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
  await page.route("**/api/roster?*", (route) =>
    route.fulfill({ json: { students: STUDENTS, teachers: TEACHERS } }),
  );
  await page.route("**/api/attendance?*", (route) => route.fulfill({ json: { studentIds: [...state] } }));
}

// 다른 교사가 바꾼 상황 — 가짜 서버 상태를 바꾸고 창 포커스 재조회로 화면에 반영
async function changedByOther(page: Page, id: string, attended: boolean) {
  const state = attendedByPage.get(page);
  if (!state) throw new Error("setup 먼저");
  if (attended) state.add(id);
  else state.delete(id);
  await page.evaluate(() => window.dispatchEvent(new Event("visibilitychange")));
}

// 토글 POST를 받아 가짜 상태에 반영하고 보낸 내용을 모은다 (서버·시트에 닿지 않음)
async function captureSaves(page: Page) {
  const saves: { studentId: string; status: string }[] = [];
  const state = attendedByPage.get(page) ?? new Set<string>();
  await page.route("**/api/attendance", async (route) => {
    if (route.request().method() !== "POST") return route.fallback();
    const body = route.request().postDataJSON() as { studentId: string; status: "출석" | "결석" };
    saves.push({ studentId: body.studentId, status: body.status });
    if (body.status === "출석") state.add(body.studentId);
    else state.delete(body.studentId);
    await route.fulfill({ json: { status: body.status } });
  });
  return saves;
}

async function openSearch(page: Page) {
  await page.goto("/");
  await launcher(page).tap();
  await expect(searchInput(page)).toBeFocused();
}

const resultRow = (page: Page, name: RegExp) =>
  overlay(page).getByRole("listitem").filter({ hasText: name }).getByRole("button").first();

const launcher = (page: Page) => page.getByRole("button", { name: "이름 검색 열기" });
const fab = (page: Page) => page.getByRole("button", { name: "이름 검색", exact: true });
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
    // 동작 줄이기 — 오버레이와 안쪽 요소의 전환 시간이 모두 0
    const durations = await overlay(page).evaluate((root) =>
      [root, ...root.querySelectorAll(".search-row, .search-field, .search-fade")].flatMap((el) =>
        getComputedStyle(el).transitionDuration.split(", "),
      ),
    );
    expect(new Set(durations)).toEqual(new Set(["0s"]));

    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();
    await expect(overlay(page)).toBeHidden();
  });

  test("태블릿 가로(1024px)에서도 열기 바가 보이고 똑같이 열린다", async ({ page }) => {
    await setup(page);
    await page.setViewportSize({ width: 1024, height: 768 });
    await openSearch(page);
    await searchInput(page).fill("ㅎㄱㄷ");
    await expect(overlay(page).getByRole("listitem")).toHaveText([/홍길동.*1학년 1반/]);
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

  test("초성으로 찾으면 소속과 상태가 붙은 결과가 정렬되어 나온다", async ({ page }) => {
    await setup(page);
    await openSearch(page);
    await searchInput(page).fill("ㄱㅁ");

    await expect(overlay(page).getByText("검색 결과 3명")).toBeVisible();
    const rows = overlay(page).getByRole("listitem");
    await expect(rows).toHaveText([/강민서.*선생님 · 총무팀.*체크/, /김민준.*3학년 1반.*체크/, /김민지.*1학년 2반.*출석/]);
  });

  test("동명이인은 소속으로 구분되고, 섞은 입력·공백도 찾는다", async ({ page }) => {
    await setup(page);
    await openSearch(page);
    await searchInput(page).fill("이 영ㅎ");
    await expect(overlay(page).getByRole("listitem")).toHaveText([/이영희.*2학년 1반/, /이영희.*새친구/]);
  });

  test("미출석 줄을 탭하면 출석 + 검색어 비움 + 포커스 유지 + 방금 체크 + 실행 취소 알림", async ({ page }) => {
    await setup(page);
    const saves = await captureSaves(page);
    await openSearch(page);
    await searchInput(page).fill("ㄱㅁㅈ");
    await resultRow(page, /김민준/).tap();

    await expect(searchInput(page)).toHaveValue("");
    await expect(searchInput(page)).toBeFocused();
    await expect(overlay(page).getByText("방금 체크 1명")).toBeVisible();
    await expect(overlay(page).getByRole("status")).toContainText("김민준 출석");
    await expect(overlay(page).getByText("2 / 8")).toBeVisible();
    expect(saves).toEqual([{ studentId: "s-6", status: "출석" }]);
  });

  test("실행 취소를 누르면 해제 요청이 가고 방금 체크에서 빠진다", async ({ page }) => {
    await setup(page);
    const saves = await captureSaves(page);
    await openSearch(page);
    await searchInput(page).fill("박민");
    await resultRow(page, /박민수/).tap();
    await overlay(page).getByRole("button", { name: "실행 취소" }).tap();

    await expect(overlay(page).getByText("방금 체크")).toHaveCount(0);
    await expect(overlay(page).getByText("이름이나 초성을 입력하세요")).toBeVisible();
    await expect(overlay(page).getByText("1 / 8")).toBeVisible();
    expect(saves).toEqual([
      { studentId: "s-2", status: "출석" },
      { studentId: "s-2", status: "결석" },
    ]);
  });

  test("방금 체크의 취소로도 되돌린다", async ({ page }) => {
    await setup(page);
    const saves = await captureSaves(page);
    await openSearch(page);
    await searchInput(page).fill("홍");
    await resultRow(page, /홍길동/).tap();
    await overlay(page).getByRole("button", { name: "홍길동 출석 취소" }).tap();

    await expect(overlay(page).getByText("방금 체크")).toHaveCount(0);
    expect(saves.map((s) => s.status)).toEqual(["출석", "결석"]);
  });

  test("이미 출석한 줄을 탭하면 해제되고 검색어는 그대로, 되돌리기 알림", async ({ page }) => {
    await setup(page);
    const saves = await captureSaves(page);
    await openSearch(page);
    await searchInput(page).fill("김민지");
    await resultRow(page, /김민지/).tap();

    await expect(searchInput(page)).toHaveValue("김민지");
    await expect(resultRow(page, /김민지/)).toHaveAttribute("aria-pressed", "false");
    await expect(overlay(page).getByRole("status")).toContainText("김민지 출석 취소");
    await expect(overlay(page).getByRole("button", { name: "되돌리기" })).toBeVisible();
    expect(saves).toEqual([{ studentId: "s-3", status: "결석" }]);
  });

  test("맞는 이름이 없으면 안내가 나온다", async ({ page }) => {
    await setup(page);
    await openSearch(page);
    await searchInput(page).fill("ㅋㅋ");
    await expect(overlay(page).getByText("“ㅋㅋ”와 맞는 이름이 없어요")).toBeVisible();
  });

  test("필터칩이 선택돼 있어도 세션 전체에서 찾고, 닫으면 필터가 그대로다", async ({ page }) => {
    await setup(page);
    await page.goto("/");
    await page.getByRole("button", { name: /^2학년/ }).tap();
    await expect(page.getByRole("button", { name: "홍길동", exact: true })).toHaveCount(0);

    await launcher(page).tap();
    await searchInput(page).fill("홍길");
    await expect(overlay(page).getByRole("listitem")).toHaveText([/홍길동.*1학년 1반/]);

    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();
    await expect(page.getByRole("button", { name: "이영희", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "홍길동", exact: true })).toHaveCount(0);
  });

  test("닫으면 검색어·방금 체크가 비고 메인 스크롤 위치가 그대로다", async ({ page }) => {
    await setup(page);
    await captureSaves(page);
    await page.setViewportSize({ width: 390, height: 480 });
    await page.goto("/");
    await expect(page.getByRole("button", { name: "홍길동", exact: true })).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, 300));
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(0);
    await launcher(page).evaluate((el: HTMLElement) => el.click());
    await searchInput(page).fill("박민");
    await resultRow(page, /박민수/).tap();
    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();

    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await launcher(page).evaluate((el: HTMLElement) => el.click());
    await expect(searchInput(page)).toHaveValue("");
    await expect(overlay(page).getByText("이름이나 초성을 입력하세요")).toBeVisible();
  });

  test("열기 바가 화면 위로 사라지면 떠 있는 버튼이 생기고, 누르면 그 자리에서 열린다", async ({ page }) => {
    await setup(page);
    await page.setViewportSize({ width: 390, height: 480 });
    await page.goto("/");
    await expect(launcher(page)).toBeVisible();
    await expect(fab(page)).toBeHidden();

    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    const before = await page.evaluate(() => window.scrollY);
    await expect(fab(page)).toBeVisible();
    await fab(page).tap();
    await expect(searchInput(page)).toBeFocused();
    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();

    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(fab(page)).toBeHidden();
  });

  test("기기 뒤로가기는 오버레이만 닫고 메인(주소·스크롤·필터)은 그대로, 한 번 더 뒤로가면 이전 화면", async ({ page }) => {
    await setup(page);
    await page.setViewportSize({ width: 390, height: 480 });
    await page.goto("/birthday");
    await page.goto("/");
    await page.getByRole("button", { name: /^2학년/ }).tap();
    await expect(page.getByRole("button", { name: "홍길동", exact: true })).toHaveCount(0);
    await page.evaluate(() => window.scrollTo(0, 120));

    await launcher(page).evaluate((el: HTMLElement) => el.click());
    await searchInput(page).fill("홍길");
    const before = await page.evaluate(() => window.scrollY);
    expect(before).toBeGreaterThan(0);
    await page.goBack();
    await expect(overlay(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    expect(await page.evaluate(() => window.scrollY)).toBe(before);
    await expect(page.getByRole("button", { name: "이영희", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "홍길동", exact: true })).toHaveCount(0);

    await page.goBack();
    await expect(page).toHaveURL(/\/birthday$/);
  });

  test("←로 닫은 뒤 뒤로가기는 바로 이전 화면으로 간다", async ({ page }) => {
    await setup(page);
    await page.goto("/birthday");
    await page.goto("/");
    await launcher(page).tap();
    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();
    await expect(overlay(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/birthday$/);
  });

  test("미출석만을 켜면 출석한 사람이 결과에서 빠지고, 끄면 돌아오며, 닫으면 꺼진다", async ({ page }) => {
    await setup(page);
    const saves = await captureSaves(page);
    await openSearch(page);
    const absentOnly = overlay(page).getByRole("button", { name: "미출석만" });
    await searchInput(page).fill("ㄱㅁ");
    await expect(overlay(page).getByRole("listitem")).toHaveCount(3);

    await absentOnly.tap();
    await expect(absentOnly).toHaveAttribute("aria-pressed", "true");
    await expect(searchInput(page)).toBeFocused();
    await expect(overlay(page).getByRole("listitem")).toHaveText([/강민서/, /김민준/]);
    await expect(overlay(page).getByText("검색 결과 2명")).toBeVisible();

    // 체크한 사람은 다음 검색부터 바로 빠진다
    await resultRow(page, /김민준/).tap();
    await expect.poll(() => saves.length).toBe(1);
    await searchInput(page).fill("김민");
    await expect(overlay(page).getByRole("listitem")).toHaveCount(0);
    await expect(overlay(page).getByText("“김민”와 맞는 사람은 모두 출석했어요")).toBeVisible();

    await absentOnly.tap();
    await expect(overlay(page).getByRole("listitem")).toHaveText([/김민준/, /김민지/]);

    await absentOnly.tap();
    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();
    await launcher(page).tap();
    await expect(absentOnly).toHaveAttribute("aria-pressed", "false");
  });

  test("지난 예배 조회 중에는 검색은 되지만 탭해도 요청·알림이 없다", async ({ page }) => {
    await setup(page);
    await page.clock.setFixedTime(new Date("2026-11-11T11:00:00+09:00")); // 수요일
    const saves = await captureSaves(page);
    await openSearch(page);
    await searchInput(page).fill("박민");
    const row = resultRow(page, /박민수/);
    await expect(row).toContainText("잠김");
    await expect(row).toBeDisabled();
    expect(saves).toEqual([]);
    await expect(overlay(page).getByRole("status")).toHaveCount(0);
  });

  test("다른 교사가 체크하면 폴링 뒤 결과 상태가 바뀐다", async ({ page }) => {
    let attended = ["s-3"];
    await page.clock.install({ time: SUNDAY_SERVICE });
    await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
    await page.route("**/api/roster?*", (route) =>
      route.fulfill({ json: { students: STUDENTS, teachers: TEACHERS } }),
    );
    await page.route("**/api/attendance?*", (route) => route.fulfill({ json: { studentIds: attended } }));
    await openSearch(page);
    await searchInput(page).fill("홍길");
    await expect(resultRow(page, /홍길동/)).toHaveAttribute("aria-pressed", "false");

    attended = ["s-3", "s-1"];
    await page.clock.runFor(31_000);
    await expect(resultRow(page, /홍길동/)).toHaveAttribute("aria-pressed", "true");
  });
});

test.describe("터치 기기 · REVIEW 수정", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, reducedMotion: "reduce" });

  test("체크 뒤 다른 교사가 해제했으면 실행 취소가 다시 출석시키지 않고, 방금 체크의 취소도 숨는다", async ({ page }) => {
    await setup(page);
    const saves = await captureSaves(page);
    await openSearch(page);
    await searchInput(page).fill("ㄱㅁㅈ");
    await resultRow(page, /김민준/).tap();
    await expect.poll(() => saves.length).toBe(1);

    await changedByOther(page, "s-6", false);
    await expect(overlay(page).getByText("1 / 8")).toBeVisible();
    await expect(overlay(page).getByRole("button", { name: "김민준 출석 취소" })).toHaveCount(0);

    await overlay(page).getByRole("button", { name: "실행 취소" }).tap();
    await expect(overlay(page).getByRole("status")).toHaveCount(0);
    await expect(overlay(page).getByText("1 / 8")).toBeVisible();
    expect(saves).toEqual([{ studentId: "s-6", status: "출석" }]);
  });

  test("방금 체크에서 취소한 뒤 되돌리면 다시 방금 체크에 들어간다", async ({ page }) => {
    await setup(page);
    const saves = await captureSaves(page);
    await openSearch(page);
    await searchInput(page).fill("홍길");
    await resultRow(page, /홍길동/).tap();
    await overlay(page).getByRole("button", { name: "홍길동 출석 취소" }).tap();
    await expect(overlay(page).getByText("방금 체크")).toHaveCount(0);

    await overlay(page).getByRole("button", { name: "되돌리기" }).tap();
    await expect(overlay(page).getByText("방금 체크 1명")).toBeVisible();
    await expect(overlay(page).getByRole("button", { name: "홍길동 출석 취소" })).toBeVisible();
    await expect.poll(() => saves.map((x) => x.status)).toEqual(["출석", "결석", "출석"]);
  });

  test("←로 닫자마자 다시 열어도 저절로 닫히지 않고, 뒤로가기 기록도 하나만 남는다", async ({ page }) => {
    await setup(page);
    await page.goto("/birthday");
    await page.goto("/");
    await launcher(page).tap();
    await expect(searchInput(page)).toBeFocused();
    // ←와 열기를 같은 처리 안에서 — history.back()의 popstate가 오기 전에 다시 연다
    await page.evaluate(() => {
      (document.querySelector('[aria-label="검색 닫기"]') as HTMLElement).click();
      (document.querySelector('[aria-label="이름 검색 열기"]') as HTMLElement).click();
    });
    await page.waitForTimeout(500);
    await expect(overlay(page)).toBeVisible();

    await page.goBack();
    await expect(overlay(page)).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/birthday$/);
  });

  test("지난 예배 조회 중 잠긴 줄을 탭해도 입력칸 포커스가 남는다", async ({ page }) => {
    await setup(page);
    await page.clock.setFixedTime(new Date("2026-11-11T11:00:00+09:00")); // 수요일
    await openSearch(page);
    await searchInput(page).fill("박민");
    const box = await resultRow(page, /박민수/).boundingBox();
    if (!box) throw new Error("결과 줄 없음");
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect(searchInput(page)).toBeFocused();
  });

  test("열린 채 폴링이 실패해 오버레이가 사라지면 쌓아 둔 뒤로가기 기록도 걷힌다", async ({ page }) => {
    let fail = false;
    await page.clock.install({ time: SUNDAY_SERVICE });
    await page.addInitScript(() => sessionStorage.setItem("session_token", "e2e"));
    await page.route("**/api/roster?*", (route) =>
      route.fulfill({ json: { students: STUDENTS, teachers: TEACHERS } }),
    );
    await page.route("**/api/attendance?*", (route) =>
      fail ? route.fulfill({ status: 500, json: {} }) : route.fulfill({ json: { studentIds: ["s-3"] } }),
    );
    await page.goto("/birthday");
    await openSearch(page);

    fail = true;
    await page.clock.runFor(31_000);
    await page.clock.runFor(20_000); // React Query 재시도 3번
    await expect(page.getByRole("dialog", { name: "이름 검색", includeHidden: true })).toHaveCount(0);
    await expect(page).toHaveURL(/\/$/);

    await page.goBack();
    await expect(page).toHaveURL(/\/birthday$/);
  });
});

test.describe("터치 기기 · 움직임 켬", () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 844 }, reducedMotion: "no-preference" });

  test("움직임이 있어도 열면 포커스, 체크가 되고, 닫힌 뒤엔 오버레이가 완전히 숨는다", async ({ page }) => {
    await setup(page);
    const saves = await captureSaves(page);
    await openSearch(page);
    await expect(overlay(page)).toHaveCSS("clip-path", "inset(0px)");
    await expect(overlay(page)).toHaveCSS("transition-duration", "0.28s, 0s");
    await searchInput(page).fill("홍길");
    await resultRow(page, /홍길동/).tap();
    await expect(overlay(page).getByText("방금 체크 1명")).toBeVisible();
    expect(saves).toEqual([{ studentId: "s-1", status: "출석" }]);

    await overlay(page).getByRole("button", { name: "검색 닫기" }).tap();
    await expect(page.getByRole("dialog", { name: "이름 검색", includeHidden: true })).toHaveCSS("visibility", "hidden");
    await page.getByRole("button", { name: "박민수", exact: true }).tap();
    await expect.poll(() => saves.length).toBe(2);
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
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByRole("button", { name: "이름 검색", exact: true, includeHidden: true })).toBeHidden();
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
