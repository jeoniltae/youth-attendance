// 404 화면 E2E — 없는 주소로 들어가 상태 코드·문구·버튼 링크·폭별 배치를 본다. 데이터 API를 부르지 않는 화면이라 가짜 응답이 필요 없다

import { expect, test } from "@playwright/test";

const MISSING = "/this-page-does-not-exist";

test("없는 주소는 404와 함께 길 잃은 양 화면을 보여 준다", async ({ page }) => {
  const res = await page.goto(MISSING);
  expect(res?.status()).toBe(404);
  // 이 검사는 dev 서버라 운영 빌드에서만 생기는 head 순서 문제(루트 제목이 앞서는 것)는 못 잡는다 — not-found를 바꾸면 next start로 한 번 본다
  await expect(page).toHaveTitle("페이지를 찾을 수 없어요");
  await expect(page.getByRole("heading", { name: "길을 잃었나 봐요" })).toBeVisible();
  await expect(page.getByRole("img", { name: "길을 잃고 두리번거리는 양" })).toBeVisible();
  await expect(page.getByRole("link", { name: "출석 화면" })).toHaveAttribute("href", "/");
  await expect(page.getByRole("link", { name: "사용 안내" })).toHaveAttribute("href", "/guide");
  // 공개 화면이라 관리·교적부 화면 링크를 두지 않는다
  await expect(page.locator('a[href^="/members"], a[href^="/registry"], a[href^="/teachers"]')).toHaveCount(0);
});

for (const width of [360, 390]) {
  test(`휴대폰 ${width}px에서 가로로 넘치지 않고 한 단으로 쌓인다`, async ({ page }) => {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(MISSING);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    const sheep = await page.getByRole("img", { name: "길을 잃고 두리번거리는 양" }).boundingBox();
    const heading = await page.getByRole("heading", { name: "길을 잃었나 봐요" }).boundingBox();
    expect(heading!.y).toBeGreaterThan(sheep!.y + sheep!.height);
  });
}

test("PC 1280px에서는 일러스트 왼쪽·문구 오른쪽 두 단이다", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 800 });
  await page.goto(MISSING);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow).toBeLessThanOrEqual(0);
  const sheep = await page.getByRole("img", { name: "길을 잃고 두리번거리는 양" }).boundingBox();
  const heading = await page.getByRole("heading", { name: "길을 잃었나 봐요" }).boundingBox();
  expect(heading!.x).toBeGreaterThan(sheep!.x + sheep!.width);
});
