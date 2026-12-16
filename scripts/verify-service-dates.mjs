// 예배일(주일 + 매년 12/25) 날짜와 주일만 세는 집계 검사 (시트 접근 없음, 더미 데이터만)
// 실행: node scripts/verify-service-dates.mjs

import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

// API 두 개는 실제 GET을 실행한다 — @/ 경로를 src/로 잇고 시트·인증·로그만 가짜로 바꾼다.
// 진짜 sheets.ts를 읽으려 하면 운영 시트에 닿을 수 있으므로 바로 실패시킨다.
const STUBS = {
  '@/lib/sheets': `export const SHEET = { ATTENDANCE: 'ATTENDANCE', STUDENTS: 'STUDENTS', TEACHERS: 'TEACHERS' };
    export const readSheet = async (name) => globalThis.fakeSheets[name];`,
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
    assert.ok(!/\/lib\/(sheets|auth)\.ts$/.test(url), '진짜 시트·인증 모듈을 읽으면 안 된다');
    return next(url, context);
  },
});

const {
  addDays, mostRecentServiceDate, mostRecentSunday, parseInputDate, serviceDatesThisYear, sundaysThisYear, toInputDateValue,
} = await import('../src/lib/date.ts');
const { countByMember, countServiceDays } = await import('../src/lib/attendance-count.ts');
const { buildRangeStats, resolveRange } = await import('../src/lib/attendance-range.ts');
const { GET: getStats } = await import('../src/app/api/stats/route.ts');
const { GET: getMemberStats } = await import('../src/app/api/stats/member/route.ts');
const { NextRequest } = (await import('next/server.js')).default;

// ── 체크 대상 날짜 ──
const target = (today) => toInputDateValue(mostRecentServiceDate(parseInputDate(today)));
const cases = [
  ['2026-12-20', '2026-12-20'], ['2026-12-24', '2026-12-20'], ['2026-12-25', '2026-12-25'],
  ['2026-12-26', '2026-12-25'], ['2026-12-27', '2026-12-27'], ['2027-01-01', '2026-12-27'],
  ['2027-01-03', '2027-01-03'], ['2027-12-25', '2027-12-25'], ['2027-12-26', '2027-12-26'],
  ['2033-12-25', '2033-12-25'],
];
for (const [today, expected] of cases) assert.equal(target(today), expected, today);

// 15년 동안 매일 — 주일은 하루도 막히지 않고, 12/25가 아닌 날은 고치기 전과 열림 여부가 같다
let sundays = 0;
for (let day = '2026-01-01'; day <= '2040-12-31'; day = addDays(day, 1)) {
  const isSunday = new Date(`${day}T00:00:00Z`).getUTCDay() === 0;
  const christmas = `${day.slice(0, 4)}-12-25`;
  if (isSunday) {
    sundays++;
    assert.equal(target(day), day, `주일 ${day}`);
  }
  if (day === christmas) assert.equal(target(day), day, `성탄절 ${day}`);
  else {
    const before = toInputDateValue(mostRecentSunday(parseInputDate(day)));
    assert.equal(target(day) === day, before === day, `평소 ${day}`);
  }

  const list = serviceDatesThisYear(parseInputDate(day));
  const sundayList = sundaysThisYear(parseInputDate(day));
  assert.deepEqual(list, [...new Set(day >= christmas ? [...sundayList, christmas] : sundayList)].sort().reverse(), `목록 ${day}`);
  if (list.length > 0) assert.equal(list[0], target(day), `목록 첫 날짜 ${day}`);
}
assert.ok(sundays > 780);

// ── /history 조회 구간 — 평일 성탄절은 기간과 상관없이 하루, 주일 기간에는 성탄절이 끼지 않는다 ──
const december = sundaysThisYear(parseInputDate('2026-12-27'));
for (const preset of [1, 4, 'year', 'custom']) {
  assert.deepEqual(
    resolveRange(december, '2026-12-25', preset, '2026-12-06'),
    { from: '2026-12-25', to: '2026-12-25', weeks: 1 }, `성탄절 기간 ${preset}`,
  );
}
assert.deepEqual(resolveRange(december, '2026-12-27', 2, ''), { from: '2026-12-20', to: '2026-12-27', weeks: 2 });
assert.deepEqual(resolveRange(december, '2026-12-27', 'custom', '2026-12-06'), { from: '2026-12-06', to: '2026-12-27', weeks: 4 });
assert.deepEqual(resolveRange([], '', 4, ''), { from: '', to: '', weeks: 1 });

// ── 집계 네 곳 ──
const students = [
  { ID: 'A', Session: '오전', Grade: '1' }, { ID: 'B', Session: '오전', Grade: '1' },
  { ID: 'C', Session: '오전', Grade: '2' }, { ID: 'D', Session: '오후', Grade: '3' },
];
const teachers = [{ ID: 'T', Session: '오전' }];
const rows = (byDate) =>
  Object.entries(byDate).flatMap(([Date, ids]) => ids.map((StudentID) => ({ Date, StudentID, Status: '출석' })));

const realNow = Date.now;
async function aggregate(byDate, today) {
  const attendance = rows(byDate);
  globalThis.fakeSheets = { ATTENDANCE: attendance, STUDENTS: students, TEACHERS: teachers };
  Date.now = () => new Date(`${today}T11:00:00+09:00`).getTime();
  try {
    const call = async (handler, url) => (await handler(new NextRequest(`http://localhost${url}`))).json();
    const from = `${today.slice(0, 4)}-01-01`;
    const range = buildRangeStats(byDate, new Set(['A', 'B', 'C', 'T']));
    const stats = await call(getStats, `/api/stats?session=${encodeURIComponent('오전')}`);
    return {
      counts: countByMember(attendance, from, today),
      days: countServiceDays(attendance, from, today),
      stats: { weeks: stats.weeks, overall: stats.overall, grade1: stats.grade1, teachers: stats.teachers },
      member: await call(getMemberStats, '/api/stats/member?id=A'),
      range: { counts: Object.fromEntries(range.attendCounts), totals: range.weeklyTotals },
    };
  } finally {
    Date.now = realNow;
  }
}

const SUNDAY_ONLY = {
  '2026-03-01': ['A', 'D'],
  '2026-12-13': ['A', 'B', 'C', 'T'],
  '2026-12-20': ['A', 'C', 'T'],
  '2026-12-27': ['A', 'B', 'D'],
};
// 주일만 세도록 고치기 전 코드로 구한 값 — 주일 기록만 있으면 숫자가 그대로여야 한다
const BEFORE = {
  counts: { A: 4, B: 2, C: 2, D: 2, T: 2 },
  days: 4,
  stats: {
    weeks: 4,
    overall: { rate: 63, attended: 10, total: 16 },
    grade1: { rate: 75, attended: 6, total: 8, count: 2 },
    teachers: { rate: 50, attended: 2, total: 4, count: 1 },
  },
  member: { count3m: 3, total3m: 3, count1y: 4, total1y: 4 },
  range: {
    counts: { A: 4, B: 2, C: 2, T: 2 },
    totals: [
      { date: '2026-03-01', attended: 1 }, { date: '2026-12-13', attended: 4 },
      { date: '2026-12-20', attended: 3 }, { date: '2026-12-27', attended: 2 },
    ],
  },
};
assert.deepEqual(await aggregate(SUNDAY_ONLY, '2026-12-28'), BEFORE, '주일 기록만 — 고치기 전과 같다');

// 평일 성탄절을 더해도 네 곳 모두 그대로 (한 곳씩 비교해 어디가 틀렸는지 보이게)
const withChristmas = await aggregate({ ...SUNDAY_ONLY, '2026-12-25': ['A', 'B', 'T'] }, '2026-12-28');
const wrong = Object.keys(BEFORE).filter((key) => {
  try { assert.deepEqual(withChristmas[key], BEFORE[key]); return false; } catch { return true; }
});
assert.deepEqual(wrong, [], '평일 성탄절이 집계에 들어갔다');

// 주일 성탄절은 평소 주일처럼 센다
const sundayChristmas = await aggregate({ '2033-12-18': ['A'], '2033-12-25': ['A', 'B'] }, '2033-12-28');
assert.deepEqual(sundayChristmas.counts, { A: 2, B: 1 });
assert.equal(sundayChristmas.days, 2);
assert.equal(sundayChristmas.stats.weeks, 2);
assert.deepEqual(sundayChristmas.member, { count3m: 2, total3m: 2, count1y: 2, total1y: 2 });
assert.deepEqual(sundayChristmas.range.counts, { A: 2, B: 1 });

console.log(`통과: 체크 대상 날짜 ${cases.length}개, 15년 매일(주일 ${sundays}번), 예배일 목록, 조회 구간, 집계 네 곳`);
