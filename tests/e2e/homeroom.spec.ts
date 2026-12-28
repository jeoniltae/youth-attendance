// 반별 담임·부담임 E2E — 교사 저장 검증(400은 시트 접근 전이라 실시트에 닿지 않는다), 메인·/members 반 머리·새친구 칩, 교사 팝업 입력

import { expect, test, type Locator, type Page } from "@playwright/test";
import { loginApi } from "./auth";

const student = (id: string, cls: string, name: string, grade = "1") => ({
  id, session: "오전", grade, class: cls, name, phone: "", parentPhone: "", address: "",
  birthdate: "", school: "", teacher: "", notes: "", attendanceRate: "", baptism: "", gender: "",
});
const teacher = (
  id: string,
  name: string,
  homeroom?: { homeroomClass: string; homeroomRole: string },
  team = "1학년교사",
) => ({
  id, session: "오전", team, name, phone: "", address: "", birthdate: "", notes: "",
  lunarBirthdate: false, ...homeroom,
});

// 1-1반: 담임+부담임 / 1-2반: 담임만 / 1-3반: 배정 없음. 강구름은 반 배정 필드 자체가 없는 응답(헤더 추가 전)
// 홍길동의 학생 Teacher 칸에는 옛 자유 입력 값(옛표기)이 남아 있다 — 화면에 보이면 안 된다
const ROSTER = {
  students: [
    { ...student("S1", "1", "홍길동"), teacher: "옛표기" },
    student("S2", "2", "김철수"),
    student("S3", "3", "이영희"),
    student("S4", "", "윤새봄", "새친구"),
  ],
  teachers: [
    teacher("T1", "박하늘", { homeroomClass: "1", homeroomRole: "담임" }),
    teacher("T2", "최바다", { homeroomClass: "1", homeroomRole: "부담임" }),
    teacher("T3", "정나무", { homeroomClass: "2", homeroomRole: "담임" }),
    teacher("T4", "강구름"),
    teacher("T5", "서단비", undefined, "새친구반"),
  ],
};
const WITHOUT_NEW_FAMILY_TEACHER = {
  ...ROSTER,
  teachers: ROSTER.teachers.filter((t) => t.team !== "새친구반"),
};

async function openMain(page: Page, roster = ROSTER) {
  await page.route("**/api/roster?*", (route) => route.fulfill({ json: roster }));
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

  test("새친구 섹션 머리에 새친구반 담당 칩을 보여 준다", async ({ page }) => {
    await openMain(page);
    await expect(sectionHead(page, "새친구")).toContainText("담당 서단비");
  });

  test("새친구반 교사가 없으면 담당 칩이 없다", async ({ page }) => {
    await openMain(page, WITHOUT_NEW_FAMILY_TEACHER);
    await expect(page.getByRole("button", { name: "윤새봄" })).toBeVisible();
    await expect(sectionHead(page, "새친구")).not.toContainText("담당");
  });
});

// 팀 목록(TEAM_ORDER)에 없는 팀의 교사는 명단에서 빠지므로, 보이는지와 순서를 함께 본다
test("교역자는 총무팀 위에, 인턴교사는 학년교사와 새친구반 사이에 보인다", async ({ page }) => {
  await openMain(page, {
    ...ROSTER,
    teachers: [
      ...ROSTER.teachers,
      teacher("T6", "한이슬", undefined, "인턴교사"),
      teacher("T7", "오솔길", undefined, "총무팀"),
      teacher("T8", "문바위", undefined, "교역자"),
    ],
  });
  await expect(page.getByRole("button", { name: "한이슬" })).toBeVisible();
  await expect(page.getByRole("button", { name: "문바위" })).toBeVisible();
  const titles = await page.getByRole("heading", { level: 3 }).allTextContents();
  expect(titles.filter((t) => /교역자|총무팀|교사|새친구반/.test(t))).toEqual([
    "교역자", "총무팀", "1학년교사", "인턴교사", "새친구반",
  ]);
});

// 카드 순서 — 메인과 /members가 같은 그룹 함수를 쓴다
const SECTION_ORDER = ["1학년", "새친구", "선생님"];

test("메인과 /members에서 새친구가 선생님 바로 위에 보인다", async ({ page }) => {
  await openMain(page);
  await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: /학년|새친구|선생님/ })).toHaveText(SECTION_ORDER);
  await openMembers(page);
  await expect(page.getByRole("heading", { level: 2 }).filter({ hasText: /학년|새친구|선생님/ })).toHaveText(SECTION_ORDER);
});

test("교사 등록 창의 팀 기본값은 맨 앞 교역자가 아니라 총무팀이다", async ({ page }) => {
  await openMembers(page);
  await page.getByRole("button", { name: "교사 등록" }).click();
  const team = page.getByRole("dialog").getByLabel("팀");
  await expect(team).toHaveValue("총무팀");
  await expect(team.locator("option").first()).toHaveText("교역자");
});

// 섹션 머리 = 학년·새친구 섹션 제목과 칩을 담은 줄
const sectionHead = (page: Page, label: string) =>
  page.getByRole("heading", { level: 2, name: label, exact: true }).locator("..");

async function mockMembersApis(page: Page) {
  await page.route("**/api/students?*", (route) => route.fulfill({ json: { students: ROSTER.students } }));
  await page.route("**/api/teachers?*", (route) => route.fulfill({ json: { teachers: ROSTER.teachers } }));
  await page.route("**/api/stats/member?*", (route) =>
    route.fulfill({ json: { count3m: 0, total3m: 0, count1y: 0, total1y: 0 } }),
  );
  await page.addInitScript(() => sessionStorage.setItem("admin_token", "e2e"));
}

async function openMembers(page: Page) {
  await mockMembersApis(page);
  await page.goto("/members");
  await expect(page.getByRole("button", { name: /^홍길동/ })).toBeVisible();
}

test.describe("/members 반 머리·새친구 칩", () => {
  test("학생 카드에 옛 담당 교사 문구가 없다", async ({ page }) => {
    await openMembers(page);
    await expect(page.getByRole("button", { name: /^홍길동/ })).not.toContainText("옛표기");
  });

  test("반 머리에 메인과 같은 담임·부담임 칩을 보여 준다", async ({ page }) => {
    await openMembers(page);
    await expect(classHead(page, "1-1반")).toContainText("담임 박하늘");
    await expect(classHead(page, "1-1반")).toContainText("부담임 최바다");
    await expect(classHead(page, "1-2반")).toContainText("부담임 없음");
    await expect(classHead(page, "1-3반")).not.toContainText("담임");
  });

  test("새친구 섹션 머리에 담당 칩을 보여 준다", async ({ page }) => {
    await openMembers(page);
    await expect(sectionHead(page, "새친구")).toContainText("담당 서단비");
  });

  test("휴대폰 폭에서 가로로 넘치지 않는다", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openMembers(page);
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
  // 저장 API는 관리자 인증이 있어야 검증 단계까지 간다
  let headers: Record<string, string>;
  test.beforeEach(async ({ request }) => {
    headers = await loginApi(request, "admin");
  });

  test("허용 밖 역할이면 400", async ({ request }) => {
    const res = await request.put("/api/teachers/T-0000-000", {
      headers,
      data: { ...TEACHER_BODY, homeroomClass: "2", homeroomRole: "반장" },
    });
    expect(res.status()).toBe(400);
  });

  test("반 번호가 1~2자리 숫자가 아니면 400", async ({ request }) => {
    const res = await request.post("/api/teachers", {
      headers,
      data: { ...TEACHER_BODY, homeroomClass: "2반", homeroomRole: "담임" },
    });
    expect(res.status()).toBe(400);
  });

  // 학년교사가 아니면 반 배정은 어차피 비워지므로 역할 값을 따지지 않는다 — 검증을 지나 시트 접근(무효 자격증명 → 500)까지 간다
  test("학년교사가 아닌 팀은 역할 값이 이상해도 400이 아니다", async ({ request }) => {
    const res = await request.put("/api/teachers/T-0000-000", {
      headers,
      data: { ...TEACHER_BODY, team: "총무팀", homeroomClass: "", homeroomRole: "반장" },
    });
    expect(res.status()).not.toBe(400);
    expect(res.status()).not.toBe(401);
  });

  test("반이 있는데 역할이 비면 400", async ({ request }) => {
    const res = await request.post("/api/teachers", {
      headers,
      data: { ...TEACHER_BODY, homeroomClass: "2", homeroomRole: "" },
    });
    expect(res.status()).toBe(400);
  });
});

// /members — 관리자 게이트 통과 후 1학년교사 팝업. 저장 PUT은 가로채 본문만 확인한다
async function openTeacherForm(page: Page, saveStatus = 200) {
  await mockMembersApis(page);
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

// /members 학생 팝업 — 담당 교사는 반 배정에서 찾아 보여 주기만 하고, 저장 본문의 teacher는 원래 값을 그대로 보낸다
async function openStudentForm(page: Page, name: string) {
  await mockMembersApis(page);
  const saved: Record<string, unknown>[] = [];
  await page.route("**/api/students/*", async (route) => {
    if (route.request().method() !== "PUT") return route.fallback();
    const body = route.request().postDataJSON();
    saved.push(body);
    await route.fulfill({ json: { student: { id: "S1", attendanceRate: "", ...body } } });
  });
  await page.goto("/members");
  await page.getByRole("button", { name: new RegExp(`^${name}`) }).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  return saved;
}

// 반 칸 — 필수 표시(*)가 라벨 이름에 붙어 정확히 "반"으로는 찾지 못한다
const classInput = (dialog: Locator) => dialog.getByRole("textbox", { name: /^반/ });

test.describe("학생 팝업 담당 교사", () => {
  test("반 배정의 담임·부담임을 읽기 전용으로 보여 준다", async ({ page }) => {
    await openStudentForm(page, "홍길동");
    const field = page.getByRole("dialog").getByLabel("담당 교사");
    await expect(field).toHaveValue("담임 박하늘 · 부담임 최바다");
    await expect(field).not.toBeEditable();
  });

  test("반을 바꾸면 담당 교사 표시가 바로 바뀐다", async ({ page }) => {
    await openStudentForm(page, "홍길동");
    const dialog = page.getByRole("dialog");
    await classInput(dialog).fill("2");
    await expect(dialog.getByLabel("담당 교사")).toHaveValue("담임 정나무");
    await classInput(dialog).fill("3");
    await expect(dialog.getByLabel("담당 교사")).toHaveValue("미배정");
  });

  test("저장 본문의 teacher는 열 때 받은 값 그대로다", async ({ page }) => {
    const saved = await openStudentForm(page, "홍길동");
    const dialog = page.getByRole("dialog");
    await classInput(dialog).fill("2");
    await dialog.getByRole("button", { name: "수정 완료" }).click();
    await expect.poll(() => saved.length).toBe(1);
    expect(saved[0]).toMatchObject({ class: "2", teacher: "옛표기" });
  });

  test("새친구 학생은 새친구반 교사를 보여 준다", async ({ page }) => {
    await openStudentForm(page, "윤새봄");
    await expect(page.getByRole("dialog").getByLabel("담당 교사")).toHaveValue("서단비");
  });
});

// /registry(개발 서버 전용 — E2E 서버가 next dev라 라우트가 있다). 반별 칩 줄 = "담임 및 부담임"/"담당 교사" 라벨이 있는 줄
async function openRegistry(page: Page, roster: typeof ROSTER = ROSTER) {
  await page.route("**/api/registry?*", (route) => route.fulfill({ json: roster }));
  await page.route("**/api/stats/rates*", (route) => route.fulfill({ json: { rates: {} } }));
  await page.addInitScript(() => sessionStorage.setItem("registry_token", "e2e"));
  await page.goto("/registry");
}
const registryChips = (page: Page, legend: string) =>
  page.getByText(legend, { exact: true }).locator("..");

test.describe("교적부 반별 담당 칩", () => {
  test("학년 탭 칩은 반 배정 기반이고 배정 없는 반은 미배정이다", async ({ page }) => {
    await openRegistry(page);
    await page.getByRole("button", { name: "1학년" }).click();
    const chips = registryChips(page, "담임 및 부담임");
    await expect(chips).toContainText("담임 박하늘 · 부담임 최바다");
    await expect(chips).toContainText("담임 정나무");
    await expect(chips).toContainText("미배정");
    await expect(chips).not.toContainText("옛표기");
  });

  test("새친구 탭에 새친구반 담당 칩이 있다", async ({ page }) => {
    await openRegistry(page);
    await page.getByRole("button", { name: "새친구" }).click();
    const chips = registryChips(page, "담당 교사");
    await expect(chips).toContainText("새친구반");
    await expect(chips).toContainText("서단비");
  });

  test("반 배정 필드가 없는 응답이면 학년 칩이 모두 미배정이다", async ({ page }) => {
    const bare = {
      ...ROSTER,
      teachers: ROSTER.teachers.map(({ id, team, name }) => teacher(id, name, undefined, team)),
    };
    await openRegistry(page, bare);
    await page.getByRole("button", { name: "1학년" }).click();
    const chips = registryChips(page, "담임 및 부담임");
    await expect(chips).toContainText("1반");
    await expect(chips).not.toContainText("박하늘");
    await expect(chips).not.toContainText("옛표기");
  });
});

// REVIEW 지적 — 세션 전환·반 공백·ID 없는 교사·휴대폰 폭·읽기 전용 표시
test.describe("REVIEW 수정", () => {
  test("팝업에서 소속을 바꾸면 다른 세션 교사를 보여 주지 않는다", async ({ page }) => {
    await openStudentForm(page, "홍길동");
    const dialog = page.getByRole("dialog");
    await dialog.getByRole("combobox", { name: /^소속/ }).selectOption("오후");
    await expect(dialog.getByLabel("담당 교사")).toHaveValue("저장 후 확인");
  });

  test("학생 반 값에 공백이 있어도 메인 반 머리 칩을 찾는다", async ({ page }) => {
    await openMain(page, {
      ...ROSTER,
      students: ROSTER.students.map((s) => (s.id === "S2" ? { ...s, class: "2 " } : s)),
    });
    // 반 제목은 시트 값 그대로("1-2 반")지만 칩은 공백을 무시하고 찾는다
    await expect(classHead(page, "1-2 반")).toContainText("담임 정나무");
  });

  test("ID가 없는 교사는 교적부 칩에 넣지 않는다", async ({ page }) => {
    await openRegistry(page, {
      ...ROSTER,
      teachers: [...ROSTER.teachers, teacher("", "유령교사", { homeroomClass: "3", homeroomRole: "담임" })],
    });
    await page.getByRole("button", { name: "1학년" }).click();
    await expect(registryChips(page, "담임 및 부담임")).not.toContainText("유령교사");
  });

  test("휴대폰 폭에서 담당 교사 문구가 잘리지 않고 읽기 전용으로 보인다", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    await openStudentForm(page, "홍길동");
    const dialog = page.getByRole("dialog");
    const field = dialog.getByLabel("담당 교사");
    await expect(field).toHaveValue("담임 박하늘 · 부담임 최바다");
    const cut = await field.evaluate((el: HTMLInputElement) => el.scrollWidth - el.clientWidth);
    expect(cut).toBeLessThanOrEqual(0);
    const bg = (loc: Locator) => loc.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(await bg(field)).not.toBe(await bg(dialog.getByRole("textbox", { name: /^이름/ })));
  });
});
