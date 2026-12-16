// 장결 규칙과 장결을 다루는 API 검사 (운영 시트 접근 없음, 더미 데이터만)
// 실행: node scripts/verify-absence.mjs

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mock } from 'node:test';

// 실제 라우트와 sheets.ts를 그대로 실행하고, 맨 아래 googleapis만 메모리 시트로 바꾼다 —
// 어느 칸에 쓰는지까지 확인하면서 네트워크에는 닿지 않는다. 진짜 googleapis를 읽으려 하면 실패시킨다.
const STUBS = {
  googleapis: 'export const google = { auth: { GoogleAuth: class {} }, sheets: () => globalThis.fakeClient };',
  '@/lib/auth': 'export const requireRole = async () => null;',
  '@/lib/log': 'export const logApiError = (_label, error) => { throw error; };',
};
registerHooks({
  resolve(specifier, context, next) {
    if (specifier in STUBS) return { url: `stub:${specifier}`, format: 'module', shortCircuit: true };
    if (specifier === 'next/server') return next('next/server.js', context);
    if (specifier.startsWith('@/')) return next(new URL(`../src/${specifier.slice(2)}.ts`, import.meta.url).href, context);
    return next(specifier, context);
  },
  load(url, context, next) {
    if (url.startsWith('stub:')) return { format: 'module', source: STUBS[url.slice(5)], shortCircuit: true };
    assert.ok(!/\/node_modules\/(googleapis|google-auth-library)|\/lib\/auth\.ts$/.test(url), '진짜 시트·인증 모듈을 읽으면 안 된다');
    return next(url, context);
  },
});

// ── 메모리 시트 — grids[시트][행][열], writes는 쓴 범위와 값 ──
let grids = {};
let writes = [];
function put({ range, values }) {
  const [, sheet, column, row] = range.match(/^(\w+)!([A-Z])(\d+)$/);
  writes.push({ range, values });
  values[0].forEach((value, i) => { (grids[sheet][row - 1] ??= [])[column.charCodeAt(0) - 65 + i] = value; });
}
const readRange = (range) => {
  const [sheet, part] = range.split('!');
  return structuredClone(part === '1:1' ? grids[sheet].slice(0, 1) : grids[sheet]);
};
globalThis.fakeClient = {
  spreadsheets: {
    values: {
      get: async ({ range }) => ({ data: { values: readRange(range) } }),
      batchGet: async ({ ranges }) => ({ data: { valueRanges: ranges.map((r) => ({ values: readRange(r) })) } }),
      update: async ({ range, requestBody }) => put({ range, values: requestBody.values }),
      batchUpdate: async ({ requestBody }) => requestBody.data.forEach(put),
      append: async ({ range, requestBody }) => put({ range: `${range}!A${grids[range].length + 1}`, values: requestBody.values }),
    },
  },
};

const STUDENT_HEADER = [
  'ID', 'Session', 'Grade', 'Class', 'Name', 'Phone', 'ParentPhone', 'Address', 'Birthdate',
  'School', 'Teacher', 'Notes', '출석률', '세례', 'gender',
];
const studentRow = (id, grade, cls, absentSince, name = '홍길동', session = '오전') =>
  [id, session, grade, cls, name, '010-0000-0000', '', '', '', '', '', '비고', '', '', '', absentSince];
function setStudents(rows, header = [...STUDENT_HEADER, '장결지정일']) {
  grids = { Students: [header, ...rows.map((r) => r.slice(0, header.length))] };
  writes = [];
}
const setToday = (day) => {
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: new Date(`${day}T11:00:00+09:00`) });
};

const { absentSinceOf, isCounted, needsClass } = await import('../src/lib/absence.ts');
const { PUT: putAbsence } = await import('../src/app/api/students/[id]/absence/route.ts');
const { PUT: putStudent } = await import('../src/app/api/students/[id]/route.ts');
const { GET: getStudents } = await import('../src/app/api/students/route.ts');
const { GET: getRoster } = await import('../src/app/api/roster/route.ts');
const { NextRequest } = (await import('next/server.js')).default;

async function call(handler, url, { id, body } = {}) {
  const request = new NextRequest(`http://localhost${url}`, body ? { method: 'PUT', body: JSON.stringify(body) } : undefined);
  const res = await handler(request, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json() };
}
const absence = (id, body) => call(putAbsence, `/api/students/${id}/absence`, { id, body });

// ── 규칙 ──
const since = (value) => absentSinceOf({ 장결지정일: value });
assert.equal(since('2026-12-13'), '2026-12-13');
assert.equal(since(' 2026-12-13 '), '2026-12-13');
for (const bad of ['', '2026/12/13', '2026-13-40', '2026-02-30', '2026-12-1', '장결', '46003']) assert.equal(since(bad), '', bad);
assert.equal(absentSinceOf({}), '');

const RULE = [ // [지정일, 예배일, 출석, 대상]
  ['', '2026-12-13', false, true], [undefined, '2026-12-13', false, true],
  ['2026-12-13', '2026-12-06', false, true], ['2026-12-13', '2026-12-13', false, false],
  ['2026-12-13', '2026-12-20', false, false], ['2026-12-13', '2026-12-13', true, true],
  ['2026-12-13', '2026-12-20', true, true], ['2026-12-13', '2026-12-06', true, true],
];
for (const [s, date, attended, expected] of RULE) assert.equal(isCounted(s, date, attended), expected, `${s} ${date} ${attended}`);
assert.deepEqual([needsClass('1', ''), needsClass('1', '2'), needsClass('새친구', ''), needsClass('', '')], [true, false, false, false]);

// ── 지정 ──
const BASE = [studentRow('A', '1', '1', ''), studentRow('B', '2', '3', ''), studentRow('C', '1', '', '2026-10-18'), studentRow('N', '새친구', '', '2026-10-18')];
setToday('2026-12-16');
setStudents(BASE);
let res = await absence('B', { absent: true });
assert.deepEqual(res, { status: 200, json: { absentSince: '2026-12-13', class: '3' } });
assert.deepEqual(writes, [{ range: 'Students!P3', values: [['2026-12-13']] }], '지정일 한 칸만 쓴다');

// 다시 지정해도 날짜가 그대로다
setToday('2026-12-30');
writes = [];
res = await absence('B', { absent: true });
assert.equal(res.json.absentSince, '2026-12-13');
assert.deepEqual(writes, []);

// 평일 성탄절 다음 날에는 성탄절이 가장 최근 예배일이다 (메인이 보여 주는 날짜와 같다)
setToday('2026-12-26');
setStudents(BASE);
assert.equal((await absence('A', { absent: true })).json.absentSince, '2026-12-25');

// 잘못 입력된 값은 장결이 아니므로 새로 지정된다
setStudents([studentRow('A', '1', '1', '2026/12/1')]);
assert.equal((await absence('A', { absent: true })).json.absentSince, '2026-12-25');

// ── 해제 ──
setStudents(BASE);
assert.equal((await absence('C', { absent: false })).status, 400);
assert.equal((await absence('C', { absent: false, class: ' ' })).status, 400);
assert.deepEqual(writes, [], '반을 고르지 않으면 아무 칸도 쓰지 않는다');
assert.deepEqual((await absence('C', { absent: false, class: '2' })).json, { absentSince: '', class: '2' });
assert.deepEqual(writes, [{ range: 'Students!P4', values: [['']] }, { range: 'Students!D4', values: [['2']] }]);
writes = [];
assert.equal((await absence('N', { absent: false })).status, 200);
assert.deepEqual(writes, [{ range: 'Students!P5', values: [['']] }], '새친구는 반 없이 해제된다');

// 반이 있는 학생은 해제하며 반이 바뀌지 않는다
setStudents([studentRow('A', '1', '1', '2026-12-13')]);
await absence('A', { absent: false, class: '9' });
assert.deepEqual(writes, [{ range: 'Students!P2', values: [['']] }]);

// ── 거절 ──
setStudents(BASE);
assert.equal((await absence('X', { absent: true })).status, 404);
for (const body of [{}, { absent: 'true' }]) assert.equal((await absence('A', body)).status, 400);
for (const header of [STUDENT_HEADER, [...STUDENT_HEADER, '장결지정일 ']]) {
  setStudents(BASE, header);
  for (const absent of [true, false]) {
    res = await absence('A', { absent });
    assert.equal(res.status, 409);
    assert.match(res.json.error, /장결지정일/);
  }
  assert.deepEqual(writes, []);
}

// ── 학생 정보 저장은 A~O 15칸만 써서 지정일이 남는다 ──
setStudents(BASE);
await call(putStudent, '/api/students/C', { id: 'C', body: { session: '오전', grade: '1', class: '', name: '홍길동', notes: '새 비고' } });
assert.equal(writes.length, 1);
assert.equal(writes[0].range, 'Students!A4');
assert.equal(writes[0].values[0].length, 15);
assert.equal(grids.Students[3][15], '2026-10-18');

// ── 조회 ──
const url = (path) => `${path}?session=${encodeURIComponent('오전')}`;
grids.Teachers = [['ID', 'Session', 'Team', 'Name']];
const sinceList = (json) => json.students.map((s) => s.absentSince);
assert.deepEqual(sinceList((await call(getStudents, url('/api/students'))).json), ['', '', '2026-10-18', '2026-10-18']);
const roster = (await call(getRoster, url('/api/roster'))).json;
assert.deepEqual(sinceList(roster), ['', '', '2026-10-18', '2026-10-18']);
assert.deepEqual(Object.keys(roster.students[0]).sort(), ['absentSince', 'class', 'grade', 'id', 'name', 'session'], '명단에 개인정보가 늘지 않는다');
// 열이 없으면 장결자가 없는 것과 같다
setStudents(BASE, STUDENT_HEADER);
grids.Teachers = [['ID', 'Session', 'Team', 'Name']];
assert.deepEqual(sinceList((await call(getRoster, url('/api/roster'))).json), ['', '', '', '']);

console.log('verify-absence: 모든 검사 통과');
