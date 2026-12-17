// 장결자 E2E — 더미 명단 가짜 응답, 서버·시트에 닿지 않는다

import { expect, test, type Locator, type Page } from "@playwright/test";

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

// ── 장결자 화면과 학생 관리 — 지정·해제·저장이 실제로 바뀌는 가짜 서버 ──
type FakeStudent = Record<string, string>;
const person = (id: string, grade: string, cls: string, name: string, absentSince = "", notes = ""): FakeStudent => ({
  id, session: "오전", grade, class: cls, name, phone: "", parentPhone: "", address: "", birthdate: "2010-03-14",
  school: "", teacher: "", notes, attendanceRate: "", baptism: "", gender: "", absentSince,
});
const stat = (lastDate: string, missedWeeks: number, attendedSince = 0, recent = false) => ({
  lastDate, missedWeeks, attendedSince, recent,
});
const HOMEROOM = {
  id: "t-1", session: "오전", team: "1학년교사", name: "박하늘", phone: "", address: "", birthdate: "", notes: "",
  lunarBirthdate: false, homeroomClass: "1", homeroomRole: "담임",
};

const makeState = () => ({
  students: [
    person("s-1", "1", "1", "홍길동"),
    person("s-2", "2", "3", "박민수"),
    person("c-1", "1", "2", "이영희"),
    person("a-2", "2", "", "장하늘", "2026-10-18"),
    person("a-3", "새친구", "", "장보라", "2026-10-18"),
    person("a-1", "1", "1", "장예린", "2026-11-01", "이사 예정"),
  ],
  overview: {
    serviceWeeks: 40,
    candidateIds: ["c-1"],
    stats: {
      "c-1": stat("2026-09-06", 13),
      "a-1": stat("2026-08-02", 19),
      "a-2": stat("", 40),
      "a-3": stat("2026-07-05", 23),
    } as Record<string, ReturnType<typeof stat>>,
  },
  /** 지정·해제·저장·등록 본문 */
  saved: [] as Record<string, unknown>[],
  /** 값이 있으면 지정·해제를 이 문구로 거절한다 */
  rejectWith: "",
});

async function openAdmin(page: Page, path: string, state = makeState()) {
  await page.clock.setFixedTime(new Date("2026-12-16T11:00:00+09:00"));
  await page.addInitScript(() => {
    sessionStorage.setItem("session_token", "e2e");
    sessionStorage.setItem("admin_token", "e2e");
  });
  const ofSession = (url: string) => {
    const session = new URL(url).searchParams.get("session");
    return state.students.filter((s) => s.session === session);
  };
  await page.route("**/api/auth?role=*", (route) => route.fulfill({ status: 204 }));
  await page.route("**/api/students?*", (route) => route.fulfill({ json: { students: ofSession(route.request().url()) } }));
  await page.route("**/api/roster?*", (route) =>
    route.fulfill({ json: { students: ofSession(route.request().url()), teachers: [HOMEROOM] } }),
  );
  await page.route("**/api/teachers?*", (route) => route.fulfill({ json: { teachers: [HOMEROOM] } }));
  await page.route("**/api/absences?*", (route) => route.fulfill({ json: state.overview }));
  await page.route("**/api/attendance?*", (route) => route.fulfill({ json: { studentIds: [] } }));
  await page.route("**/api/stats/member?*", (route) =>
    route.fulfill({ json: { count3m: 0, total3m: 12, count1y: 0, total1y: 40 } }),
  );
  await page.route("**/api/attendance", (route) => {
    const { studentId, date } = route.request().postDataJSON();
    state.overview.stats[studentId] = stat(date, 0, 1, true);
    return route.fulfill({ json: { status: "출석" } });
  });
  await page.route("**/api/students/*", (route) => {
    const body = route.request().postDataJSON();
    state.saved.push(body);
    const student = state.students.find((s) => route.request().url().includes(s.id))!;
    const { absentSince } = student;
    Object.assign(student, body, { absentSince }); // 실제 서버처럼 저장은 지정일을 건드리지 않는다
    return route.fulfill({ json: { student } });
  });
  await page.route("**/api/students/*/absence", (route) => {
    if (state.rejectWith) return route.fulfill({ status: 409, json: { error: state.rejectWith } });
    const body = route.request().postDataJSON();
    state.saved.push(body);
    const student = state.students.find((s) => route.request().url().includes(s.id))!;
    student.absentSince = body.absent ? "2026-12-13" : "";
    if (body.class) student.class = body.class;
    return route.fulfill({ json: { absentSince: student.absentSince, class: student.class } });
  });
  await page.route("**/api/students", (route) => {
    const body = route.request().postDataJSON();
    state.saved.push(body);
    const sameName = state.students
      .filter((s) => s.absentSince && s.name === body.name.trim())
      .map((s) => ({ session: s.session, grade: s.grade, class: s.class }));
    if (sameName.length > 0 && !body.allowSameName) return route.fulfill({ status: 409, json: { error: "e2e", sameName } });
    const student = { ...person("new-1", "1", "1", body.name), ...body };
    state.students.push(student);
    return route.fulfill({ status: 201, json: { student } });
  });
  await page.goto(path);
  return state;
}

const tab = (page: Page, label: string) => page.getByRole("button", { name: label, exact: true });
const notice = (page: Page) => page.getByRole("region", { name: "다시 출석한 학생" });
const confirmDialog = (page: Page) => page.getByRole("dialog", { name: /할까요/ });
const expectNames = (area: Locator, expected: string[]) =>
  expect(area.getByRole("button", { name: /정보 수정$/ })).toHaveText(expected);

async function goClientSide(page: Page, path: string) {
  await page.evaluate((target) => {
    (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(target);
  }, path);
  await expect(page).toHaveURL(path);
}

test.describe("장결자 화면", () => {
  test("두 탭의 인원수와 표가 맞고, 학년·반·이름 순서다", async ({ page }) => {
    await openAdmin(page, "/absentees");
    await expect(tab(page, "장결자 3명")).toHaveAttribute("aria-pressed", "true");
    await expectNames(page.getByRole("table"), ["장예린", "장하늘", "장보라"]);
    const row = (name: string) => page.getByRole("row").filter({ hasText: name });
    for (const text of ["1학년 1반", "2026-08-02", "19주", "2026-11-01", "3월 14일", "담임 박하늘", "이사 예정"]) {
      await expect(row("장예린")).toContainText(text);
    }
    await expect(row("장하늘")).toContainText("2학년 반 미배정");
    await expect(row("장하늘")).toContainText("올해 출석 없음");
    await expect(notice(page)).toHaveCount(0);

    await tab(page, "장결 후보 1명").click();
    await expectNames(page.getByRole("table"), ["이영희"]);
    await expect(row("이영희")).toContainText("13주");
    await expect(page.getByRole("columnheader", { name: "비고" })).toHaveCount(0);
  });

  test("휴대폰에서는 목록으로 나오고, 내려도 탭이 위에 남는다", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    const state = makeState();
    for (let i = 0; i < 30; i++) state.students.push(person(`m-${i}`, "3", "1", `더미${i}`, "2026-10-18"));
    await openAdmin(page, "/absentees", state);
    await expect(page.getByRole("table")).toBeHidden();
    const item = (name: string) => page.getByRole("listitem").filter({ hasText: name });
    await expect(item("장하늘")).toContainText("올해 출석 없음 · 2026-10-18부터 장결");
    await expect(item("장예린")).toContainText("마지막 출석 2026-08-02 · 19주 결석");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(tab(page, "장결자 33명")).toBeInViewport();
  });

  test("다시 출석한 학생은 1명이면 한 문장, 3명은 모두, 4명부터 접고, 두 탭에서 모두 보인다", async ({ page }) => {
    const state = makeState();
    state.overview.stats["a-1"] = stat("2026-12-06", 1, 2, true);
    await openAdmin(page, "/absentees", state);
    await expect(notice(page)).toContainText("장예린 학생이 12월 6일에 다시 출석했습니다(지정 후 2번)");
    await tab(page, "장결 후보 1명").click();
    await expect(notice(page)).toBeVisible();

    state.overview.stats["a-2"] = stat("2026-12-13", 0, 1, true);
    state.overview.stats["a-3"] = stat("2026-11-29", 2, 1, true);
    await page.reload();
    await expect(notice(page)).toContainText("다시 출석한 학생 3명");
    await expectNames(notice(page), ["장하늘", "장예린", "장보라"]);
    await expect(notice(page).getByRole("button", { name: /더 보기/ })).toHaveCount(0);

    state.students.push(person("a-4", "3", "1", "장소망", "2026-10-18"));
    state.overview.stats["a-4"] = stat("2026-11-22", 3, 1, true);
    await page.reload();
    await expect(notice(page).getByRole("listitem")).toHaveCount(3);
    await notice(page).getByRole("button", { name: "1명 더 보기" }).click();
    await expect(notice(page).getByRole("listitem")).toHaveCount(4);
    await notice(page).getByRole("button", { name: "접기" }).click();
    await expect(notice(page).getByRole("listitem")).toHaveCount(3);
  });

  test("빈 탭은 이유를 알려 주고, 새해 데이터(출석 0건)에서도 장결자가 나온다", async ({ page }) => {
    const state = makeState();
    state.overview = { serviceWeeks: 0, candidateIds: [], stats: { "a-2": stat("", 0), "a-3": stat("", 0), "a-1": stat("", 0) } };
    await openAdmin(page, "/absentees", state);
    await expectNames(page.getByRole("table"), ["장예린", "장하늘", "장보라"]);
    await tab(page, "장결 후보 0명").click();
    await expect(page.getByText("올해 예배가 있던 주일이 아직 0번입니다. 12번이 쌓이면 후보가 나옵니다.")).toBeVisible();

    state.overview.serviceWeeks = 40;
    state.students = state.students.filter((s) => !s.absentSince);
    await page.reload();
    await expect(page.getByText("장결자가 없습니다")).toBeVisible();
    await tab(page, "장결 후보 0명").click();
    await expect(page.getByText("주일 12번을 연속으로 결석한 학생이 없습니다")).toBeVisible();
  });

  test("후보를 지정하면 장결자 탭으로 옮겨지고, 해제하면 빠진다", async ({ page }) => {
    const state = await openAdmin(page, "/absentees");
    await tab(page, "장결 후보 1명").click();
    await page.getByRole("button", { name: "이영희 장결 지정" }).click();
    await confirmDialog(page).getByRole("button", { name: "장결 지정" }).click();
    await expect(confirmDialog(page)).toHaveCount(0);
    await expect(tab(page, "장결 후보 0명")).toBeVisible();
    await tab(page, "장결자 4명").click();
    await page.getByRole("button", { name: "이영희 장결 해제" }).click();
    await confirmDialog(page).getByRole("button", { name: "장결 해제" }).click();
    await expect(tab(page, "장결자 3명")).toBeVisible();
    expect(state.saved).toEqual([{ absent: true }, { absent: false }]);
  });

  test("반이 없는 학생은 반을 골라야 해제되고, 새친구는 바로 해제된다", async ({ page }) => {
    const state = await openAdmin(page, "/absentees");
    await page.getByRole("button", { name: "장하늘 장결 해제" }).click();
    const release = confirmDialog(page).getByRole("button", { name: "장결 해제" });
    await expect(release).toBeDisabled();
    await confirmDialog(page).getByRole("combobox").selectOption("3");
    await release.click();
    await expect(tab(page, "장결자 2명")).toBeVisible();

    await page.getByRole("button", { name: "장보라 장결 해제" }).click();
    await expect(confirmDialog(page).getByRole("combobox")).toHaveCount(0);
    await release.click();
    await expect(tab(page, "장결자 1명")).toBeVisible();
    expect(state.saved).toEqual([{ absent: false, class: "3" }, { absent: false }]);
  });

  test("거절되면 창 안에 이유가 나오고 목록은 그대로다", async ({ page }) => {
    const state = makeState();
    state.rejectWith = "시트에 장결지정일 머리글이 없습니다";
    await openAdmin(page, "/absentees", state);
    await page.getByRole("button", { name: "장예린 장결 해제" }).click();
    await confirmDialog(page).getByRole("button", { name: "장결 해제" }).click();
    await expect(confirmDialog(page).getByRole("alert")).toHaveText(state.rejectWith);
    await page.unroute("**/api/students/*/absence");
    await page.route("**/api/students/*/absence", (route) => route.abort());
    await confirmDialog(page).getByRole("button", { name: "장결 해제" }).click();
    await expect(confirmDialog(page).getByRole("button", { name: "장결 해제" })).toBeEnabled();
    await expect(confirmDialog(page).getByRole("alert")).not.toBeEmpty();
    await confirmDialog(page).getByRole("button", { name: "취소" }).click();
    await expect(tab(page, "장결자 3명")).toBeVisible();
  });

  test("메인을 본 뒤 지정하고 돌아가면 그 이름이 한 번도 보이지 않는다", async ({ page }) => {
    await openAdmin(page, "/");
    await expect(page.getByRole("button", { name: "이영희" })).toBeVisible();
    await goClientSide(page, "/absentees");
    await tab(page, "장결 후보 1명").click();
    await page.getByRole("button", { name: "이영희 장결 지정" }).click();
    await confirmDialog(page).getByRole("button", { name: "장결 지정" }).click();
    await expect(tab(page, "장결 후보 0명")).toBeVisible();

    // 화면이 바뀔 때마다 이름이 있는지 적어 둔다 — 옛 명단이 잠깐 비쳐도 잡는다
    await page.evaluate(() => {
      const w = window as unknown as { seen: boolean };
      w.seen = false;
      new MutationObserver(() => {
        if (location.pathname === "/" && document.body.innerText.includes("이영희")) w.seen = true;
      }).observe(document.body, { childList: true, subtree: true, characterData: true });
    });
    await goClientSide(page, "/");
    await expect(page.getByRole("button", { name: "홍길동" })).toBeVisible();
    expect(await page.evaluate(() => (window as unknown as { seen: boolean }).seen)).toBe(false);
  });

  test("이름을 눌러 반 없는 장결자의 비고를 저장해도 장결이 유지된다", async ({ page }) => {
    const state = await openAdmin(page, "/absentees");
    await page.getByRole("button", { name: "장하늘 정보 수정" }).click();
    const form = page.getByRole("dialog");
    await expect(form.getByRole("button", { name: "장결 해제" })).toBeEnabled();
    await form.getByLabel("비고").fill("연락함");
    await expect(form.getByRole("button", { name: "장결 해제" })).toBeDisabled();
    await form.getByRole("button", { name: "수정 완료" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("row").filter({ hasText: "장하늘" })).toContainText("연락함");
    await expect(tab(page, "장결자 3명")).toBeVisible();
    expect(state.saved).toHaveLength(1);
  });

  test("명단을 다시 받다 실패해도 열어 둔 팝업과 입력한 내용이 남는다", async ({ page }) => {
    await openAdmin(page, "/absentees");
    await page.getByRole("button", { name: "장하늘 정보 수정" }).click();
    const form = page.getByRole("dialog");
    await form.getByLabel("비고").fill("연락함");
    let failed = 0;
    await page.route("**/api/students?*", (route) => {
      failed++;
      return route.fulfill({ status: 500, json: { error: "e2e" } });
    });
    // 다른 탭에 다녀온 것처럼 — 명단을 다시 받는다
    await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange", { bubbles: true })));
    // 처음 1번 + 재시도 3번이 모두 실패해야 오류 상태가 된다
    await expect.poll(() => failed, { timeout: 15_000 }).toBe(4);
    await page.waitForTimeout(300);
    await expect(form.getByLabel("비고")).toHaveValue("연락함");
    await page.keyboard.press("Escape");
    await expect(tab(page, "장결자 3명")).toBeVisible();
  });

  test("팝업에서 출석을 추가하면 다시 출석한 학생 알림에 나온다", async ({ page }) => {
    await openAdmin(page, "/absentees");
    await page.getByRole("button", { name: "장예린 정보 수정" }).click();
    await page.getByRole("dialog").getByRole("button", { name: "출석 추가" }).click();
    await expect(page.getByRole("dialog").getByRole("button", { name: /추가됨/ })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(notice(page)).toContainText("장예린 학생이 12월 13일에 다시 출석했습니다(지정 후 1번)");
  });

  test("오전·오후를 바꾸면 그 세션의 장결자만 나온다", async ({ page }) => {
    const state = makeState();
    state.students.push({ ...person("p-1", "1", "5", "장소망", "2026-10-18"), session: "오후" });
    await openAdmin(page, "/absentees", state);
    await expect(tab(page, "장결자 3명")).toBeVisible();
    await tab(page, "오후").click();
    await expect(tab(page, "장결자 1명")).toBeVisible();
    await expectNames(page.getByRole("table"), ["장소망"]);
  });
});

test.describe("학생 관리의 장결", () => {
  test("명단에 장결자가 없고, 팝업에서 지정하면 사라져 장결자 화면에 나온다", async ({ page }) => {
    await openAdmin(page, "/members");
    await expect(page.getByRole("button", { name: "홍길동" })).toBeVisible();
    for (const name of ["장예린", "장하늘", "장보라"]) await expect(page.getByText(name)).toHaveCount(0);

    await page.getByRole("button", { name: "홍길동" }).click();
    const form = page.getByRole("dialog").filter({ hasText: "출석 수정" });
    await form.getByRole("button", { name: "장결 지정" }).click();
    // Esc는 위에 뜬 확인 창만 닫는다
    await expect(confirmDialog(page)).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(confirmDialog(page)).toHaveCount(0);
    await expect(form).toBeVisible();

    await form.getByRole("button", { name: "장결 지정" }).click();
    await confirmDialog(page).getByRole("button", { name: "장결 지정" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "홍길동" })).toHaveCount(0);

    await page.getByRole("link", { name: "장결자", exact: true }).click();
    await expect(tab(page, "장결자 4명")).toBeVisible();
    await expectNames(page.getByRole("table"), ["장예린", "홍길동", "장하늘", "장보라"]);
  });

  test("장결자와 같은 이름이면 저장 전에 알리고, 그래도 등록할 수 있다", async ({ page }) => {
    const state = await openAdmin(page, "/members");
    await page.getByRole("button", { name: "학생 등록" }).first().click();
    const form = page.getByRole("dialog");
    await form.getByLabel("이름").fill("장하늘");
    await form.getByLabel(/^반/).fill("1");
    await form.getByRole("button", { name: "등록", exact: true }).click();
    await expect(form.getByRole("alert")).toContainText("오전 2학년 반 미배정");
    expect(state.students).toHaveLength(6);

    // 안내가 뜬 뒤 필수 칸을 비우면 등록되지 않는다
    await form.getByLabel(/^반/).fill("");
    await form.getByRole("button", { name: "그래도 등록" }).click();
    await expect(form.getByLabel(/^반/)).toBeFocused();
    expect(state.saved).toHaveLength(1);
    await form.getByLabel(/^반/).fill("1");

    await form.getByRole("button", { name: "그래도 등록" }).click();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.getByRole("button", { name: "장하늘" })).toBeVisible();
    expect(state.saved.map((s) => s.allowSameName)).toEqual([false, true]);
  });
});

test("학생 관리의 장결자 버튼은 어느 폭에서도 카드 밖으로 잘리지 않는다", async ({ page }) => {
  await openAdmin(page, "/members");
  const link = page.getByRole("link", { name: "장결자", exact: true });
  for (const width of [360, 640, 768, 1024, 1280]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(link).toBeInViewport({ ratio: 1 });
  }
});
