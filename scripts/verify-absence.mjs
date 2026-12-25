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

// sheets.ts가 연도별 시트를 고를 수 있도록 가짜 ID만 둔다(src/lib/sheet-year.ts) — 실제 요청은 아래 메모리 시트가 받는다
process.env.GOOGLE_SPREADSHEET_ID = 'test-sheet';
process.env.GOOGLE_SPREADSHEET_IDS = '';

// ── 메모리 시트 — grids[시트][행][열], writes는 쓴 범위와 값 ──
let grids = {};
let writes = [];
let batchCalls = 0;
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
      batchUpdate: async ({ requestBody }) => {
        batchCalls++;
        requestBody.data.forEach(put);
      },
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
const { GET: getStudents, POST: postStudent } = await import('../src/app/api/students/route.ts');
const { GET: getRoster } = await import('../src/app/api/roster/route.ts');
const { averageTarget, buildRangeStats } = await import('../src/lib/attendance-range.ts');
const { groupStudentsAndTeachers } = await import('../src/lib/group-members.ts');
const { GET: getStats } = await import('../src/app/api/stats/route.ts');
const { GET: getBirthdays } = await import('../src/app/api/birthdays/route.ts');
const { GET: getNotesClass } = await import('../src/app/api/notes/class/route.ts');
const { GET: getNotesSummary } = await import('../src/app/api/notes/summary/route.ts');
const { GET: getAbsences, PUT: putAbsences } = await import('../src/app/api/absences/route.ts');
const { buildAbsenceOverview } = await import('../src/lib/absence-overview.ts');
const { makeClassToken } = await import('../src/lib/notes-token.ts');
const { addDays } = await import('../src/lib/date.ts');
const { NextRequest } = (await import('next/server.js')).default;

async function call(handler, url, { id, body, method = 'PUT' } = {}) {
  const request = new NextRequest(`http://localhost${url}`, body ? { method, body: JSON.stringify(body) } : undefined);
  const res = await handler(request, { params: Promise.resolve({ id }) });
  return { status: res.status, json: await res.json() };
}
const absence = (id, body) => call(putAbsence, `/api/students/${id}/absence`, { id, body });

// ── 규칙 ──
const since = (value) => absentSinceOf({ ID: 'A', 장결지정일: value });
assert.equal(since('2026-12-13'), '2026-12-13');
assert.equal(since(' 2026-12-13 '), '2026-12-13');
for (const bad of ['', '2026/12/13', '2026-13-40', '2026-02-30', '2026-12-1', '장결', '46003']) assert.equal(since(bad), '', bad);
assert.equal(absentSinceOf({ ID: 'A' }), '');
assert.equal(absentSinceOf({ ID: '', 장결지정일: '2026-12-13' }), '', 'ID 없는 행은 "확인 필요"에 남는다');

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

// ── 일괄 지정·해제 (PUT /api/absences) — 바꿀 칸을 모아 쓰기 요청 한 번으로 쓴다 ──
const bulk = (body) => call(putAbsences, '/api/absences', { body });
const bulkWrite = async (body) => {
  writes = [];
  batchCalls = 0;
  return bulk(body);
};
setToday('2026-12-16');
setStudents(BASE);
res = await bulkWrite({ ids: ['A', 'B', 'B'], absent: true });
assert.deepEqual(res, { status: 200, json: { updated: ['A', 'B'], skipped: [], notFound: [] } }, '같은 id는 한 번만');
assert.deepEqual(writes, [
  { range: 'Students!P2', values: [['2026-12-13']] },
  { range: 'Students!P3', values: [['2026-12-13']] },
]);
assert.equal(batchCalls, 1);

// 이미 장결인 학생은 날짜를 지킨다
setStudents([studentRow('A', '1', '1', '2026-11-01'), studentRow('B', '2', '3', '')]);
res = await bulkWrite({ ids: ['A', 'B'], absent: true });
assert.deepEqual(res.json, { updated: ['A', 'B'], skipped: [], notFound: [] });
assert.deepEqual(writes, [{ range: 'Students!P3', values: [['2026-12-13']] }]);

// 해제 — 반 없는 1~3학년은 빼고, 새친구는 해제하고, 없는 학생은 알려 준다
setStudents([studentRow('A', '1', '1', '2026-12-13'), ...BASE.slice(1)]);
res = await bulkWrite({ ids: ['A', 'C', 'N', 'X'], absent: false });
assert.deepEqual(res, { status: 200, json: { updated: ['A', 'N'], skipped: ['C'], notFound: ['X'] } });
assert.deepEqual(writes, [{ range: 'Students!P2', values: [['']] }, { range: 'Students!P5', values: [['']] }]);
assert.equal(batchCalls, 1);

// 쓸 칸이 없으면 쓰기 요청을 보내지 않는다
res = await bulkWrite({ ids: ['C', 'X'], absent: false });
assert.deepEqual(res.json, { updated: [], skipped: ['C'], notFound: ['X'] });
assert.equal(batchCalls, 0);

// 거절 — 아무 칸도 쓰지 않는다
const tooMany = Array.from({ length: 501 }, (_, i) => `S${i}`);
for (const body of [{}, { ids: [], absent: true }, { ids: 'A', absent: true }, { ids: ['A', 1], absent: true }, { ids: [''], absent: true }, { ids: ['A'] }, { ids: tooMany, absent: true }]) {
  assert.equal((await bulkWrite(body)).status, 400, JSON.stringify(body).slice(0, 40));
  assert.equal(batchCalls, 0);
}
assert.equal((await bulkWrite({ ids: Array.from({ length: 500 }, (_, i) => `S${i}`), absent: true })).status, 200, '500명까지 받는다');
setStudents(BASE, STUDENT_HEADER);
res = await bulkWrite({ ids: ['A'], absent: true });
assert.equal(res.status, 409);
assert.match(res.json.error, /장결지정일/);
assert.deepEqual(writes, []);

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

// ── 출석현황 기간 집계 ──
const WEEKS = { '2026-12-06': ['A', 'B'], '2026-12-13': ['A'], '2026-12-20': ['A'], '2026-12-25': ['X'], '2026-12-27': ['A', 'X'] };
const ids = ['A', 'B', 'X', 'Y'];
const people = ids.map((id) => ({ id }));
const range = buildRangeStats(WEEKS, new Set(ids), new Map([['X', '2026-12-20'], ['Y', '2026-12-20']]));
assert.deepEqual(Object.fromEntries(range.targetCounts), { X: 3, Y: 2 }, '지정일 전 2주, X는 출석한 12/27도 (평일 성탄절 제외)');
assert.equal(averageTarget(people, range.targetCounts, 4), (4 + 4 + 3 + 2) / 4);
assert.equal(averageTarget(people, new Map(), 4), 4, '장결자가 없으면 인원수');
assert.equal(averageTarget(people, new Map(), 0), 4);

// 반이 없는 장결자는 "확인 필요"가 아니라 그 학년 맨 뒤 "반 미배정"
const member = (id, cls, absentSince) => ({ id, session: '오전', grade: '1', class: cls, name: id, absentSince });
const grouped = groupStudentsAndTeachers([member('Y', '', '2026-10-18'), member('A', '10', ''), member('B', '2', ''), member('Z', '', '')], []);
assert.deepEqual(grouped.map((g) => g.label), ['1학년', '확인 필요']);
assert.deepEqual(grouped[0].subGroups.map((sg) => [sg.label, sg.members[0].id]), [['1-2반', 'B'], ['1-10반', 'A'], ['반 미배정', 'Y']]);
assert.deepEqual(grouped[1].members.map((m) => m.id), ['Z']);

// ── 1년 통계·생일자 ──
const attendanceGrid = (byDate) => [
  ['Date', 'StudentID', 'Status'],
  ...Object.entries(byDate).flatMap(([date, list]) => list.map((id) => [date, id, '출석'])),
];
async function yearly(sinceX, sinceY) {
  setStudents([studentRow('A', '1', '1', ''), studentRow('B', '2', '1', ''), studentRow('X', '1', '1', sinceX), studentRow('Y', '1', '2', sinceY)]);
  grids.Teachers = [['ID', 'Session', 'Team', 'Name'], ['T', '오전', '총무팀', '박하늘']];
  grids.Attendance = attendanceGrid(WEEKS);
  return (await call(getStats, url('/api/stats'))).json;
}
setToday('2026-12-28');
const plain = await yearly('', '');
assert.deepEqual(plain.overall, { rate: 30, attended: 6, total: 20 });
assert.deepEqual(plain.grade1, { rate: 42, attended: 5, total: 12, count: 3 });
const withAbsent = await yearly('2026-12-20', '2026-12-20');
assert.equal(withAbsent.weeks, 4);
assert.deepEqual(withAbsent.overall, { rate: 35, attended: 6, total: 17 });
assert.deepEqual(withAbsent.grade1, { rate: 56, attended: 5, total: 9, count: 1 });
assert.deepEqual(withAbsent.grade2, plain.grade2);
assert.deepEqual(withAbsent.teachers, plain.teachers);
// 새해 시트 — 작년에 지정된 장결자는 한 주도 들어가지 않는다
assert.deepEqual((await yearly('2025-10-19', '2025-10-19')).grade1, { rate: 100, attended: 5, total: 5, count: 1 });

await yearly('2026-12-20', '');
assert.deepEqual((await call(getBirthdays, url('/api/birthdays'))).json.students.map((s) => s.id), ['A', 'B', 'Y']);

// ── 말씀노트 ──
process.env.NOTES_QR_SECRET = 'test-secret';
const noteGrid = (byDate) => [['Date', 'Session', 'Grade', 'Class', 'StudentID'], ...Object.entries(byDate).flatMap(([d, list]) => list.map((id) => [d, '오전', '1', '1', id]))];
async function noteClass(date) {
  const token = makeClassToken('오전', '1', '1');
  const r = await call(getNotesClass, `/api/notes/class?token=${token}&date=${date}`);
  return [r.status, r.json.students?.map((s) => s.id)];
}
setStudents([studentRow('A', '1', '1', ''), studentRow('X', '1', '1', '2026-12-13')]);
grids.Attendance = attendanceGrid({ '2026-12-20': ['X'] });
grids.SermonNotes = noteGrid({ '2026-12-27': ['X'] });
assert.deepEqual(await noteClass('2026-12-06'), [200, ['A', 'X']], '지정일 전');
assert.deepEqual(await noteClass('2026-12-13'), [200, ['A']], '지정일에 결석');
assert.deepEqual(await noteClass('2026-12-20'), [200, ['A', 'X']], '출석한 날');
assert.deepEqual(await noteClass('2026-12-27'), [200, ['A', 'X']], '이미 체크된 날');
setStudents([studentRow('X', '1', '1', '2026-12-13')]);
grids.Attendance = attendanceGrid({});
grids.SermonNotes = noteGrid({});
assert.deepEqual(await noteClass('2026-12-13'), [200, []], '반 전체가 장결이어도 열린다');

const sundays = (count) => Array.from({ length: count }, (_, i) => addDays('2026-05-03', i * 7));
const notesBy = { P11: 11, P12: 12, After: 1, Before: 0 };
setStudents([
  studentRow('A', '1', '1', ''), studentRow('P11', '1', '1', '2026-08-30'), studentRow('P12', '1', '1', '2026-08-30'),
  studentRow('After', '1', '1', '2026-09-06'), studentRow('Before', '1', '1', '2026-03-01'),
]);
grids.SermonNotes = [['Date', 'StudentID'], ...Object.entries(notesBy).flatMap(([id, n]) => sundays(n).map((d) => [d, id]))];
const summary = (await call(getNotesSummary, '/api/notes/summary?period=2026-2')).json;
assert.deepEqual(summary.students.map((s) => s.id).sort(), ['A', 'After', 'P12']);
assert.deepEqual(Object.keys(summary.students[0]).sort(), ['class', 'count', 'grade', 'id', 'name', 'phone', 'session'], '응답 필드는 그대로');

// ── 장결자 화면 집계 ──
// 예배가 있던 주일 count번(5/3부터). K는 매주 나와 예배가 있던 날을 만든다
const weeksOf = (count, extra = {}) => ({ ...Object.fromEntries(sundays(count).map((d) => [d, ['K']])), ...extra });
const add = (byDate, date, ...who) => ({ ...byDate, [date]: [...(byDate[date] ?? []), ...who] });
const person = (id, absentSince = '') => ({ ID: id, Session: '오전', 장결지정일: absentSince });
const records = (byDate) => attendanceGrid(byDate).slice(1).map(([Date, StudentID, Status]) => ({ Date, StudentID, Status }));
const overview = (students, byDate, today) => buildAbsenceOverview(students, records(byDate), today);

// 주일 13번 중 첫 주에 나온 F는 12번, 둘째 주에 나온 S는 11번 연속 결석이다
const day = (n) => sundays(n).at(-1); // n번째 예배 주일
let byDate = add(add(weeksOf(13), day(1), 'F'), day(2), 'S');
const trio = [person('F'), person('S'), person('K')];
let result = overview(trio, byDate, addDays(day(13), 3));
assert.deepEqual(result, {
  serviceWeeks: 13, candidateIds: ['F'],
  stats: { F: { lastDate: day(1), missedWeeks: 12, attendedSince: 0, recent: false } },
});
// 주일 아침에 한 명만 체크돼도 전날과 같고, 그날 나온 후보는 바로 빠진다
assert.deepEqual(overview(trio, add(byDate, day(14), 'K'), day(14)), result, '오늘은 결석으로 세지 않는다');
assert.deepEqual(overview(trio, add(byDate, day(14), 'F'), day(14)).candidateIds, []);
assert.deepEqual(overview(trio, add(byDate, day(14), 'K'), addDays(day(14), 1)).candidateIds, ['F', 'S']);
// 작년 기록은 세지 않고, 예배가 12번 미만이면 올해 한 번도 안 나왔어도 후보가 없다
assert.deepEqual(overview([person('Z')], weeksOf(11, { '2025-12-28': ['Z'] }), '2026-12-16'), { serviceWeeks: 11, candidateIds: [], stats: {} });
assert.equal(overview([person('Z')], weeksOf(12), '2026-12-16').stats.Z.lastDate, '');
assert.deepEqual(overview([person('Z')], {}, '2026-12-16'), { serviceWeeks: 0, candidateIds: [], stats: {} });
assert.deepEqual(overview([person('Z', '2025-10-19')], {}, '2026-01-01').stats.Z, { lastDate: '', missedWeeks: 0, attendedSince: 0, recent: false });

// 평일 성탄절(2026-12-25 금) — 예배 주일로 세지 않고, 그날 나와도 주일 연속 결석은 이어진다
const toDecember = Object.fromEntries(Array.from({ length: 12 }, (_, i) => [addDays('2026-12-20', -7 * i), ['K']]));
const withoutXmas = overview([person('Z')], toDecember, '2026-12-26');
assert.deepEqual(overview([person('Z')], { ...toDecember, '2026-12-25': ['K'] }, '2026-12-26'), withoutXmas);
assert.deepEqual(withoutXmas.candidateIds, ['Z']);
result = overview([person('Z')], { ...toDecember, '2026-12-25': ['Z'] }, '2026-12-26');
assert.deepEqual(result.stats.Z, { lastDate: '2026-12-25', missedWeeks: 12, attendedSince: 0, recent: false });

// 다시 출석 — 최근 예배 주일 4번 안이면 알리고, 5번째 전이면 알리지 않는다. 지정 전 출석은 세지 않는다
const back = (since, ...weeks) =>
  overview([person('B', since)], weeks.reduce((acc, n) => add(acc, day(n), 'B'), weeksOf(13)), addDays(day(13), 3)).stats.B;
assert.deepEqual(back(day(5), 4, 6, 10), { lastDate: day(10), missedWeeks: 3, attendedSince: 2, recent: true });
assert.equal(back(day(5), 9).recent, false);
assert.deepEqual(back(day(13), 12), { lastDate: day(12), missedWeeks: 1, attendedSince: 0, recent: false });

// 실제 라우트 — 볼 세션 학생만, 이름 없이
setToday('2026-12-16');
setStudents([studentRow('F', '1', '1', ''), studentRow('X', '1', '1', '2026-10-18'), studentRow('P', '1', '1', '', '홍길동', '오후')]);
grids.Attendance = attendanceGrid(weeksOf(12));
res = await call(getAbsences, url('/api/absences'));
assert.equal(res.status, 200);
assert.deepEqual([res.json.candidateIds, Object.keys(res.json.stats)], [['F'], ['F', 'X']]);
assert.ok(!JSON.stringify(res.json).includes('홍길동'));
assert.equal((await call(getAbsences, '/api/absences')).status, 400);

// ── 같은 이름의 장결자 ──
const register = (body) =>
  call(postStudent, '/api/students', { method: 'POST', body: { session: '오전', grade: '1', class: '1', name: '홍길동', ...body } });
setStudents([studentRow('A', '1', '1', '', '박민수'), studentRow('X', '2', '', '2026-10-18', ' 홍길동', '오후')]);
res = await register({ name: '홍길동 ' });
assert.equal(res.status, 409);
assert.deepEqual(res.json.sameName, [{ session: '오후', grade: '2', class: '' }], '반대 세션도, 공백이 달라도 찾는다');
assert.deepEqual(writes, [], '알리기만 하고 등록하지 않는다');
assert.equal((await register({ allowSameName: 'true' })).status, 409);
assert.equal((await register({ allowSameName: true })).status, 201);
assert.equal(writes.length, 1);
writes = [];
assert.equal((await register({ name: '박민수' })).status, 201, '장결이 아닌 동명이인은 알림 없이 등록');
assert.equal(writes.length, 1);

console.log('verify-absence: 모든 검사 통과');
