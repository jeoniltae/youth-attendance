// 개발 서버 전용 라우트(교적부·교사 현황·출석률 집계·교적부 명단)가 운영 빌드에 들어가지 않았는지 검사 (시트 접근 없음)
// 실행: npm run build 직후 node scripts/verify-local-only-routes.mjs
// E2E는 next dev로만 돌아 *.local 라우트가 늘 있으므로, next.config.ts의 pageExtensions 분리가 깨져도 잡지 못한다 — 이 검사가 그 몫이다

import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const NEXT = '.next';
const LOCAL_ONLY = ['/registry', '/teachers', '/api/stats/rates', '/api/registry'];

// 1. 라우트 목록 — 세 경로가 없고, 같은 빌드에 다른 라우트는 있어야 한다(빈 목록으로 통과하지 않게)
const routes = Object.values(JSON.parse(readFileSync(join(NEXT, 'app-path-routes-manifest.json'), 'utf8')));
for (const route of ['/', '/members', '/guide', '/api/stats']) {
  assert.ok(routes.includes(route), `운영 빌드에 ${route}가 없다 — npm run build를 먼저 실행했는지 확인`);
}
for (const route of LOCAL_ONLY) {
  assert.ok(!routes.includes(route), `운영 빌드에 개발 서버 전용 라우트 ${route}가 들어갔다 — next.config.ts pageExtensions 확인`);
}

// 2. 클라이언트 번들 — 진입 버튼 링크가 남지 않았다(조건을 상수로 빼면 Turbopack이 접지 못해 남는다)
const chunks = join(NEXT, 'static', 'chunks');
const leaks = readdirSync(chunks, { recursive: true })
  .filter((file) => String(file).endsWith('.js'))
  .filter((file) => /"\/registry"|"\/teachers"/.test(readFileSync(join(chunks, String(file)), 'utf8')));
assert.deepEqual(leaks, [], `운영 번들에 교적부·교사 현황 링크가 남았다: ${leaks.join(', ')}`);

console.log(`통과: 운영 빌드 라우트 ${routes.length}개에 ${LOCAL_ONLY.join('·')} 없음, 번들에 링크 없음`);
