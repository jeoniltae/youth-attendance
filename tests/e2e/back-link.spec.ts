// 왼쪽 위 돌아가기 버튼 E2E — 휴대폰·태블릿·PC 폭에서 보이고 제목·옆 버튼과 겹치지 않는지. 데이터 API는 모두 가짜 응답

import { expect, test } from "@playwright/test";

const SCREENS = [
  { path: "/history", name: "출석체크로 돌아가기", to: "/" },
  { path: "/birthday", name: "출석체크로 돌아가기", to: "/" },
  { path: "/members", name: "출석체크로 돌아가기", to: "/" },
  { path: "/registry", name: "출석체크로 돌아가기", to: "/" },
  { path: "/teachers", name: "학생·교사 관리로 돌아가기", to: "/members" },
];

for (const { path, name, to } of SCREENS) {
  test(`${path} — 모든 폭에서 돌아가기 버튼이 보이고 눌린다`, async ({ page }) => {
    await page.route("**/api/**", (route) => route.fulfill({ status: 500, json: { error: "e2e" } }));
    await page.addInitScript(() => {
      for (const role of ["session", "registry", "admin"]) sessionStorage.setItem(`${role}_token`, "e2e");
    });
    await page.goto(path);
    const link = page.getByRole("link", { name });

    for (const width of [320, 360, 390, 768, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(link).toBeVisible();
      if (width < 640) {
        const box = (await link.boundingBox())!;
        expect([Math.round(box.width), Math.round(box.height)]).toEqual([44, 44]);
      }
      // 글자가 실제로 그려진 영역(줄 단위)과 버튼이 겹치지 않아야 한다
      const overlaps = await link.evaluate((el) => {
        const a = el.getBoundingClientRect();
        const range = document.createRange();
        return [...el.parentElement!.querySelectorAll("h1, p, button")].flatMap((node) => {
          range.selectNodeContents(node);
          return [...range.getClientRects()]
            .filter((b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)
            .map(() => node.textContent);
        });
      });
      expect(overlaps, `${width}px에서 겹치는 글자`).toEqual([]);
      if (process.env.SHOT_DIR) await page.screenshot({ path: `${process.env.SHOT_DIR}/${path.slice(1)}-${width}.png` });
    }

    await page.setViewportSize({ width: 360, height: 800 });
    await link.click();
    await expect(page).toHaveURL(to);
  });
}
