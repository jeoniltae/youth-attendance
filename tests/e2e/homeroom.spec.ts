// 반별 담임·부담임 E2E — 교사 저장 검증(400은 시트 접근 전이라 실시트에 닿지 않는다), 메인 반 머리 칩, 교사 팝업 입력

import { expect, test } from "@playwright/test";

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

  test("반이 있는데 역할이 비면 400", async ({ request }) => {
    const res = await request.post("/api/teachers", {
      data: { ...TEACHER_BODY, homeroomClass: "2", homeroomRole: "" },
    });
    expect(res.status()).toBe(400);
  });
});
