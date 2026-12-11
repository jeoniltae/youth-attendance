// 가이드 촬영 스크립트 — guide/pages/shots.json의 장면을 순서대로 찍어 guide/capture/raw/<id>.png(+.json 네모 좌표)로 저장한다.
// 사용: node guide/capture/capture.mjs [장면id ...]   (id를 주면 그 장면만 다시 찍음)
// 터치 장면("touch": true)은 Playwright chromium(hasTouch)으로 찍는다 — agent-browser 기기 흉내로는 pointer: coarse가 잡히지 않아 터치 전용 화면이 안 나온다
// 전제: 촬영용 dev 서버가 GUIDE_BASE(기본 http://localhost:3100)에서 구글 설정을 무효값으로 덮은 채 떠 있어야 한다 — guide/README.md 참고
import { execFileSync, execSync } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const GUIDE = resolve(HERE, "..");
const RAW = join(HERE, "raw");
const BASE = process.env.GUIDE_BASE ?? "http://localhost:3100";
const SESSION = "guide";
const VIEWPORT = { w: 390, h: 844, scale: 2 };

// agent-browser를 셸 없이 node로 직접 실행 — 한글·공백 인자가 Windows 셸에서 깨지지 않게
const AB_JS = join(execSync("npm root -g").toString().trim(), "agent-browser", "bin", "agent-browser.js");
function ab(...args) {
  return execFileSync(process.execPath, [AB_JS, "--session", SESSION, ...args], { encoding: "utf8" }).trim();
}
function evalJs(js) {
  // eval은 같은 페이지에서 전역 스코프를 공유하므로 블록으로 감싸 let/const 재선언 충돌을 막는다(마지막 식 값은 그대로 반환)
  const out = ab("eval", "-b", Buffer.from(`{\n${js}\n}`, "utf8").toString("base64"));
  try {
    return JSON.parse(out);
  } catch {
    return out;
  }
}

// ── 안전장치 1: 서버가 실제 시트에 연결돼 있으면 촬영하지 않는다 ─────────────
async function assertServerDisconnected() {
  let status;
  try {
    status = (await fetch(`${BASE}/api/roster?session=${encodeURIComponent("오전")}`)).status;
  } catch {
    throw new Error(`촬영 서버(${BASE})에 연결할 수 없습니다 — guide/README.md의 서버 실행 명령을 먼저 실행하세요`);
  }
  if (status === 200) {
    throw new Error("촬영 서버가 실제 스프레드시트에 연결돼 있습니다(응답 200). 구글 환경변수를 무효값으로 덮어 다시 띄우세요");
  }
}

// 페이지 안에서 요소 찾기 — {css} | {text}(정확히 일치) | {contains}(포함), 공통 옵션 nth·self·up·tag(text/contains 후보를 이 선택자로 제한).
// 기본은 버튼·링크 같은 누를 수 있는 조상까지 올라가고, self=true면 찾은 요소 그대로, up=N이면 N단계 부모로
const LOCATE = `
function __locate(loc) {
  const visible = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  let el;
  if (loc.css) {
    el = [...document.querySelectorAll(loc.css)].filter(visible)[loc.nth ?? 0];
  } else {
    const norm = (e) => (e.textContent || "").replace(/\\s+/g, " ").trim();
    const hits = [...document.querySelectorAll(loc.tag || "body *")].filter(
      (e) => visible(e) && (loc.contains ? norm(e).includes(loc.contains) : norm(e) === loc.text),
    );
    const minimal = hits.filter((e) => !hits.some((o) => o !== e && e.contains(o)));
    el = minimal[loc.nth ?? 0];
  }
  if (!el) throw new Error("요소를 찾지 못함: " + JSON.stringify(loc));
  if (loc.up) {
    for (let i = 0; i < loc.up; i++) el = el.parentElement;
  } else if (!loc.self) {
    el = el.closest("button, a, label, summary, [role=button], input, select, textarea") || el;
  }
  return el;
}`;

async function runAction(d, a) {
  const evalJs = d.eval;
  if (a.wait) return d.wait(a.wait);
  if (a.open) return d.open(BASE + a.open);
  if (a.click) return evalJs(`${LOCATE}; __locate(${JSON.stringify(a.click)}).click(); true`);
  if (a.scrollTo) {
    return evalJs(`${LOCATE}; __locate(${JSON.stringify(a.scrollTo)}).scrollIntoView({ block: "${a.block ?? "center"}" }); true`);
  }
  if (a.fill) {
    // React 제어 input은 value를 직접 넣으면 무시되므로 네이티브 setter + input 이벤트로 넣는다
    const [loc, text] = a.fill;
    return evalJs(`${LOCATE};
      let el = __locate(${JSON.stringify({ ...loc, self: true })});
      if (!/^(INPUT|TEXTAREA)$/.test(el.tagName)) el = el.querySelector("input, textarea"); // label로 찾았으면 안의 입력칸
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, "value").set.call(el, ${JSON.stringify(text)});
      el.dispatchEvent(new Event("input", { bubbles: true })); true`);
  }
  if (a.select) {
    const [loc, value] = a.select;
    return evalJs(`${LOCATE};
      let el = __locate(${JSON.stringify({ ...loc, self: true })});
      if (el.tagName !== "SELECT") el = el.querySelector("select"); // label로 찾았으면 안의 선택칸
      Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value").set.call(el, ${JSON.stringify(value)});
      el.dispatchEvent(new Event("change", { bubbles: true })); true`);
  }
  if (a.eval) return evalJs(a.eval);
  throw new Error("알 수 없는 동작: " + JSON.stringify(a));
}

// 빨간 네모 위치를 화면 대비 %로 측정
async function measureMarks(d, marks = []) {
  if (!marks.length) return [];
  const out = await d.eval(`${LOCATE};
    JSON.stringify(${JSON.stringify(marks)}.map((m) => {
      const r = __locate(m).getBoundingClientRect();
      const pad = m.pad ?? 4;
      return {
        l: ((r.left - pad) / innerWidth) * 100, t: ((r.top - pad) / innerHeight) * 100,
        w: ((r.width + pad * 2) / innerWidth) * 100, h: ((r.height + pad * 2) / innerHeight) * 100,
        label: m.label ?? null, soft: !!m.soft,
      };
    }))`);
  return typeof out === "string" ? JSON.parse(out) : out; // eval 결과 문자열은 한 번 더 감싸져 온다
}

async function main() {
  await assertServerDisconnected();

  const { shots } = JSON.parse(readFileSync(join(GUIDE, "pages", "shots.json"), "utf8"));
  const only = process.argv.slice(2);
  const targets = only.length ? shots.filter((s) => only.includes(s.id)) : shots;
  if (!targets.length) throw new Error("찍을 장면이 없습니다: " + only.join(", "));

  // init script = 더미 데이터 + fetch 가로채기 (브라우저를 새로 띄워야 등록된다)
  mkdirSync(join(HERE, "tmp"), { recursive: true });
  const initPath = join(HERE, "tmp", "init.js");
  writeFileSync(
    initPath,
    `window.__GUIDE_DATA = ${readFileSync(join(GUIDE, "mock", "data.json"), "utf8")};\n` +
      readFileSync(join(GUIDE, "mock", "intercept.js"), "utf8"),
  );
  // 장면마다 브라우저가 다르다 — 보통 장면은 agent-browser, 터치 장면은 Playwright. 필요한 쪽만 띄운다
  const drivers = {};
  const driverFor = async (shot) => {
    const kind = shot.touch ? "touch" : "plain";
    drivers[kind] ??= await (shot.touch ? startTouchDriver(initPath) : startAbDriver(initPath));
    return drivers[kind];
  };

  try {
    mkdirSync(RAW, { recursive: true });
    for (const shot of targets) {
      const d = await driverFor(shot);
      // 장면마다 가짜 상태를 처음부터 — 앞 장면의 출석·등록 결과가 섞이지 않게
      await d.open(BASE + shot.url);
      await d.eval(`sessionStorage.clear(); ${shot.noAuth ? 'sessionStorage.setItem("guide_noauth", "1");' : ""} ${shot.clockDays ? `sessionStorage.setItem("guide_clock_days", "${shot.clockDays}");` : ""} true`);
      await d.open(BASE + shot.url);
      await d.wait(shot.settle ?? 1500);
      for (const a of shot.actions ?? []) await runAction(d, a);
      await d.wait(shot.after ?? 700); // 등장 애니메이션이 끝난 뒤에 찍는다
      const marks = await measureMarks(d, shot.marks);
      await d.screenshot(join(RAW, `${shot.id}.png`));
      writeFileSync(join(RAW, `${shot.id}.json`), JSON.stringify({ viewport: VIEWPORT, marks }, null, 2));
      console.log(`✓ ${shot.id}`);
    }
  } finally {
    // 중간에 실패해도 브라우저를 남기지 않는다
    for (const d of Object.values(drivers)) await d.close();
  }
}

// agent-browser 드라이버 — 기존 장면 42장을 찍던 방식 그대로
async function startAbDriver(initPath) {
  try {
    ab("close");
  } catch {
    /* 열린 세션이 없으면 무시 */
  }
  // 직전 세션이 닫히는 중이면 연결이 거부되므로 몇 번 다시 시도한다
  for (let i = 1; ; i++) {
    try {
      execFileSync(process.execPath, [AB_JS, "--session", SESSION, "--init-script", initPath, "set", "viewport",
        String(VIEWPORT.w), String(VIEWPORT.h), String(VIEWPORT.scale)], { stdio: "ignore" }); // 데몬이 파이프를 물고 있으면 끝나지 않으므로 출력 연결 안 함
      break;
    } catch (e) {
      if (i >= 5) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1500);
    }
  }
  // 안전장치 2: 가로채기가 놓친 /api 요청은 서버에 닿기 전에 끊는다
  ab("network", "route", "**/api/**", "--abort");
  return {
    open: (url) => ab("open", url),
    eval: evalJs,
    wait: (ms) => ab("wait", String(ms)),
    screenshot: (path) => ab("screenshot", path),
    close: () => {
      try {
        ab("close");
      } catch {
        /* 이미 닫힘 */
      }
    },
  };
}

// Playwright 드라이버 — 터치 장면용. 화면 크기·배율과 안전장치(가짜 데이터 init script, /api 차단)는 agent-browser 쪽과 같다
async function startTouchDriver(initPath) {
  const { chromium } = await import("@playwright/test");
  const browser = await chromium.launch();
  const context = await browser.newContext({
    viewport: { width: VIEWPORT.w, height: VIEWPORT.h },
    deviceScaleFactor: VIEWPORT.scale,
    hasTouch: true,
    isMobile: true,
    // 1초마다 굴러가는 시계 숫자(NumberFlow)가 도는 중에 찍히지 않게 — NumberFlow는 동작 줄이기면 굴리지 않는다.
    // 검색 화면의 열림·등장 전환도 즉시 끝나므로 정지 캡처 결과는 같다
    reducedMotion: "reduce",
  });
  await context.addInitScript({ path: initPath });
  await context.route("**/api/**", (route) => route.abort()); // 안전장치 2
  const page = await context.newPage();
  return {
    open: (url) => page.goto(url),
    // agent-browser eval과 같게 블록으로 감싸 마지막 식 값을 돌려받는다
    eval: (js) => page.evaluate(`{\n${js}\n}`),
    wait: (ms) => page.waitForTimeout(Number(ms)),
    screenshot: (path) => page.screenshot({ path }),
    close: () => browser.close(),
  };
}

main().catch((e) => {
  console.error("✗ " + e.message);
  process.exit(1);
});
