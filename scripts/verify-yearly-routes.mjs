// 날짜가 든 API의 연도별 시트 고르기와 지난해 쓰기 막기 검사 (운영 시트 접근 없음, 더미 데이터만)
// 실제 라우트와 sheets.ts를 그대로 실행하고 googleapis만 시트 ID별 메모리 시트로 바꾼다 — 어느 해 시트를 읽고 쓰는지 본다.
// 실행: node scripts/verify-yearly-routes.mjs

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { mock } from 'node:test';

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

process.env.NOTES_QR_SECRET = 'test-secret';

// ── 시트 ID별 메모리 시트. calls에 [시트 ID, 동작]을 남긴다 ──
const ATT = ['Date', 'Session', 'Grade', 'Class', 'StudentID', 'Name', 'Status', 'Timestamp', 'ect', 'Type'];
const STU = ['ID', 'Session', 'Grade', 'Class', 'Name', 'Phone'];
const NOTES = ['Date', 'Session', 'Grade', 'Class', 'StudentID', 'Name', 'Timestamp'];
const TEA = ['ID', 'Session', 'Team', 'Name'];
const book = (year) => ({
  Attendance: [ATT, ['2026-12-27', '오전', '1', '1', `att-${year}`, '홍길동', '출석', '', '', 'student']],
  Students: [STU, [`stu-${year}`, '오전', '1', '1', '홍길동', '010-0000-0000']],
  Teachers: [TEA, [`tea-${year}`, '오전', '1학년교사', '홍선생']],
  SermonNotes: [NOTES, ['2026-12-27', '오전', '1', '1', `stu-${year}`, '홍길동', ''], ['2025-12-28', '오전', '1', '1', `stu-${year}`, '홍길동', '']],
});
let books = {};
let calls = [];
const read = (id, range) => {
  calls.push([id, 'read']);
  if (!books[id]) throw new Error(`없는 시트 ${id}`);
  return structuredClone(books[id][range.split('!')[0]]);
};
const write = (id) => {
  calls.push([id, 'write']);
};
globalThis.fakeClient = {
  spreadsheets: {
    get: async ({ spreadsheetId }) => {
      calls.push([spreadsheetId, 'meta']);
      return { data: { sheets: ['Students', 'Attendance', 'SermonNotes'].map((title, sheetId) => ({ properties: { title, sheetId } })) } };
    },
    batchUpdate: async ({ spreadsheetId }) => write(spreadsheetId),
    values: {
      get: async ({ spreadsheetId, range }) => ({ data: { values: read(spreadsheetId, range) } }),
      batchGet: async ({ spreadsheetId, ranges }) => ({ data: { valueRanges: ranges.map((r) => ({ values: read(spreadsheetId, r) })) } }),
      append: async ({ spreadsheetId }) => write(spreadsheetId),
      update: async ({ spreadsheetId }) => write(spreadsheetId),
      batchUpdate: async ({ spreadsheetId }) => write(spreadsheetId),
    },
  },
};

function setup({ ids, at }) {
  process.env.GOOGLE_SPREADSHEET_ID = 'old';
  process.env.GOOGLE_SPREADSHEET_IDS = ids ? JSON.stringify(ids) : '';
  books = { old: book('old'), s26: book('2026'), s27: book('2027') };
  calls = [];
  mock.timers.reset();
  mock.timers.enable({ apis: ['Date'], now: new Date(at) });
}
const usedSheets = () => [...new Set(calls.map(([id]) => id))];
const wrote = () => calls.filter(([, op]) => op === 'write').map(([id]) => id);

const { GET: getAttendance, POST: postAttendance } = await import('../src/app/api/attendance/route.ts');
const { GET: getRange } = await import('../src/app/api/attendance/range/route.ts');
const { GET: getNotesClass, POST: postNotesClass } = await import('../src/app/api/notes/class/route.ts');
const { GET: getNotesSummary } = await import('../src/app/api/notes/summary/route.ts');
const { GET: getStudents } = await import('../src/app/api/students/route.ts');
const { GET: getTeachers } = await import('../src/app/api/teachers/route.ts');
const { makeClassToken } = await import('../src/lib/notes-token.ts');
const { NextRequest } = (await import('next/server.js')).default;

async function call(handler, url, body) {
  const request = new NextRequest(`http://localhost${url}`, body ? { method: 'POST', body: JSON.stringify(body) } : undefined);
  const res = await handler(request);
  return { status: res.status, json: await res.json() };
}
const toggle = (date) =>
  call(postAttendance, '/api/attendance', { date, session: '오전', grade: '1', class: '1', studentId: 'x', name: '홍길동', type: 'student' });

const MAP = { 2026: 's26', 2027: 's27' };
const JAN1 = '2027-01-01T10:00:00+09:00';
const DEC31_LATE = '2026-12-31T23:59:00+09:00';
const JAN3 = '2027-01-03T10:00:00+09:00';

// ── 매핑 없음: 날짜 연도와 상관없이 한 시트(지금 동작). 지난해 날짜 쓰기만 막힌다
setup({ ids: null, at: JAN1 });
let r = await call(getAttendance, '/api/attendance?date=2026-12-27&session=오전');
assert.equal(r.status, 200, '매핑 없이 1/1에 12/27을 읽어도 메인이 깨지지 않는다');
assert.deepEqual(r.json.studentIds, ['att-old']);
assert.deepEqual(usedSheets(), ['old']);

setup({ ids: null, at: JAN1 });
r = await toggle('2026-12-27');
assert.equal(r.status, 403, '1/1~1/2 메인의 12/27 체크는 403');
assert.deepEqual(calls, [], '403은 시트를 부르기 전에');

setup({ ids: null, at: '2026-12-27T10:00:00+09:00' });
r = await toggle('2026-12-27');
assert.equal(r.status, 200, '올해 날짜는 지금처럼 쓴다');
assert.deepEqual(wrote(), ['old']);

setup({ ids: null, at: JAN1 });
assert.equal((await toggle('2027/01/03')).status, 400, '날짜 형식이 틀리면 400');

// ── 매핑 있음, 해가 바뀌기 전: 읽기·쓰기 모두 2026
setup({ ids: MAP, at: DEC31_LATE });
r = await toggle('2026-12-27');
assert.equal(r.status, 200);
assert.deepEqual(usedSheets(), ['s26'], '12/31 23:59에는 2026 시트에 쓴다');
setup({ ids: MAP, at: DEC31_LATE });
r = await call(getAttendance, '/api/attendance?date=2026-12-27&session=오전');
assert.deepEqual(r.json.studentIds, ['att-2026']);

// ── 매핑 있음, 1/1 이후: 날짜의 연도 시트를 읽고, 쓰기는 2027만
setup({ ids: MAP, at: JAN1 });
r = await call(getAttendance, '/api/attendance?date=2026-12-27&session=오전');
assert.deepEqual([r.status, r.json.studentIds], [200, ['att-2026']], '1/1 메인의 12/27 조회는 2026 시트');
assert.deepEqual(usedSheets(), ['s26']);

setup({ ids: MAP, at: JAN1 });
assert.equal((await toggle('2026-12-27')).status, 403);
assert.deepEqual(calls, []);

setup({ ids: MAP, at: JAN3 });
r = await toggle('2027-01-03');
assert.equal(r.status, 200);
assert.deepEqual(usedSheets(), ['s27'], '1/3 첫 쓰기는 2027 시트');
assert.deepEqual(wrote(), ['s27']);

setup({ ids: MAP, at: JAN1 });
r = await call(getAttendance, '/api/attendance?date=2025-12-28&session=오전');
assert.equal(r.status, 404, '매핑에 없는 연도는 404');

// 기간 조회: to의 연도
setup({ ids: MAP, at: JAN3 });
r = await call(getRange, '/api/attendance/range?from=2027-01-01&to=2027-01-03');
assert.deepEqual([r.status, usedSheets()], [200, ['s27']]);
setup({ ids: MAP, at: JAN3 });
r = await call(getRange, '/api/attendance/range?from=2026-12-01&to=2026-12-31');
assert.deepEqual([r.status, r.json.dates, usedSheets()], [200, { '2026-12-27': ['att-2026'] }, ['s26']]);

// 말씀노트 QR: 체크 가능 날짜는 올해뿐 — 지난해 날짜는 읽기·쓰기 모두 시트 전에 막힌다
const token = makeClassToken('오전', '1', '1');
setup({ ids: MAP, at: '2026-12-27T10:00:00+09:00' });
r = await call(getNotesClass, `/api/notes/class?token=${token}&date=2026-12-27`);
assert.deepEqual([r.status, r.json.students?.map((s) => s.id), usedSheets()], [200, ['stu-2026'], ['s26']]);
setup({ ids: MAP, at: '2026-12-27T10:00:00+09:00' });
r = await call(postNotesClass, '/api/notes/class', { token, date: '2026-12-27', studentId: 'stu-2026', status: '미작성' });
assert.deepEqual([r.status, usedSheets()], [200, ['s26']]);
setup({ ids: MAP, at: JAN1 });
r = await call(postNotesClass, '/api/notes/class', { token, date: '2026-12-27', studentId: 'stu-2026', status: '작성' });
assert.ok([400, 403].includes(r.status), '1월에 지난해 말씀노트 저장은 막힌다');
assert.deepEqual(calls, []);

// 말씀노트 집계: 기수의 연도 시트 — 1월에 지난해 3기 시상 명단
setup({ ids: MAP, at: '2027-01-05T10:00:00+09:00' });
r = await call(getNotesSummary, '/api/notes/summary?period=2026-3');
assert.deepEqual([r.status, r.json.students?.map((s) => [s.id, s.count]), usedSheets()], [200, [['stu-2026', 1]], ['s26']]);
setup({ ids: MAP, at: '2027-01-05T10:00:00+09:00' });
assert.equal((await call(getNotesSummary, '/api/notes/summary?period=2025-3')).status, 404);

// /members?year= 미리보기: 학생·교사 명단만 그 해 시트에서 읽는다
const roster = async (year) => [
  await call(getStudents, `/api/students?session=오전${year === undefined ? '' : `&year=${year}`}`),
  await call(getTeachers, `/api/teachers?session=오전${year === undefined ? '' : `&year=${year}`}`),
];
setup({ ids: MAP, at: DEC31_LATE });
let [s, t] = await roster(2027);
assert.deepEqual([s.status, s.json.students.map((x) => x.id), t.json.teachers.map((x) => x.id)], [200, ['stu-2027'], ['tea-2027']], '12월에 2027 미리보기');
assert.deepEqual(usedSheets(), ['s27']);
setup({ ids: MAP, at: DEC31_LATE });
[s] = await roster();
assert.deepEqual(s.json.students.map((x) => x.id), ['stu-2026'], 'year 없으면 올해');
setup({ ids: null, at: DEC31_LATE });
[s, t] = await roster(2027);
assert.deepEqual([s.status, t.status, calls], [404, 404, []], '매핑이 없으면 내년 미리보기는 404 — 올해 명단을 대신 보여 주지 않는다');
setup({ ids: null, at: DEC31_LATE });
[s] = await roster(2026);
assert.deepEqual([s.status, usedSheets()], [200, ['old']], '올해를 year로 줘도 된다');
setup({ ids: MAP, at: DEC31_LATE });
[s, t] = await roster('2030');
assert.deepEqual([s.status, t.status], [404, 404], '매핑에 없는 연도');
[s, t] = await roster('abc');
assert.deepEqual([s.status, t.status, calls], [400, 400, []], '숫자가 아닌 연도');

mock.timers.reset();
console.log('verify-yearly-routes: 모든 검사 통과');
