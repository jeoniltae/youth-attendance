// 연도별 시트 고르기·ID 생성 검사 — 날짜를 바꿔 넣어 1/1 전환 경계를 본다 (운영 시트 접근 없음)
// 실행: node scripts/verify-sheet-year.mjs

import assert from 'node:assert/strict';
import {
  SheetYearNotFoundError,
  fallbackWarning,
  isWritableDate,
  kstYear,
  parseSheetMap,
  hasSheetForYear,
  parseYearParam,
  readSheetId,
  sheetForScript,
  sheetIdForRead,
  sheetIdForWrite,
  withoutYearArg,
  writableYear,
  yearArg,
} from '../src/lib/sheet-year.ts';
import { generateStudentId, generateTeacherId } from '../src/lib/member-id.ts';

const at = (iso) => new Date(iso);
const DEC31_2359_KST = at('2026-12-31T14:59:59Z');
const JAN1_0000_KST = at('2026-12-31T15:00:00Z');
const XMAS_KST = at('2026-12-25T01:00:00Z'); // 성탄절 오전 10시
const MAP = { 2026: 'sheet-2026', 2027: 'sheet-2027' };
const BOTH = JSON.stringify({ 2026: 'sheet-2026', 2027: 'sheet-2027' });

// ── KST 연도: UTC 서버 시각을 넣어도 한국 날짜로 판단 ──
assert.equal(kstYear(DEC31_2359_KST), 2026, '12/31 23:59 KST는 2026');
assert.equal(kstYear(JAN1_0000_KST), 2027, '1/1 00:00 KST는 2027 (UTC로는 아직 12/31)');
assert.equal(kstYear(at('2027-01-01T08:59:00Z')), 2027);

// ── 매핑 파싱 ──
assert.deepEqual(parseSheetMap(undefined, 'old', DEC31_2359_KST), { map: { 2026: 'old' }, error: null, configured: false }, '매핑 없음 → 기존 ID가 올해');
assert.deepEqual(parseSheetMap('', 'old', JAN1_0000_KST).map, { 2027: 'old' }, '매핑 없으면 해가 바뀌어도 같은 시트(지금 동작)');
assert.deepEqual(parseSheetMap(undefined, undefined, DEC31_2359_KST).map, {});
assert.deepEqual(parseSheetMap(BOTH, 'old', DEC31_2359_KST), { map: MAP, error: null, configured: true });
for (const broken of ['{2026:"x"}', '[]', '"x"', '{"26":"x"}', '{"2026":""}', '{"2026":1}', '{}']) {
  const parsed = parseSheetMap(broken, 'old', DEC31_2359_KST);
  assert.deepEqual(parsed.map, { 2026: 'old' }, `깨진 매핑 ${broken} → 기존 ID로 계속`);
  assert.ok(parsed.error, `깨진 매핑 ${broken} → 오류 표시`);
}
// 매핑에 올해·지난해가 하나도 없으면(12월에 내년만 넣는 실수) 올해 자리를 기존 ID로 — 주일 출석이 멈추지 않게
{
  const onlyNext = parseSheetMap(JSON.stringify({ 2027: "sheet-2027" }), "old", DEC31_2359_KST);
  assert.deepEqual(onlyNext.map, { 2026: "old", 2027: "sheet-2027" }, "내년만 있으면 올해는 기존 ID");
  assert.ok(onlyNext.error?.includes("2026년이나 그 이전 시트가 없습니다"), "오류 표시");
  assert.equal(onlyNext.configured, true, "내년 미리보기는 매핑대로");
  assert.equal(sheetIdForWrite(onlyNext.map, DEC31_2359_KST), "old", "올해 쓰기는 기존 ID");
  assert.equal(readSheetId(onlyNext, 2027, DEC31_2359_KST), "sheet-2027");
  assert.deepEqual(parseSheetMap(JSON.stringify({ 2027: "sheet-2027" }), undefined, DEC31_2359_KST).map, { 2027: "sheet-2027" }, "기존 ID도 없으면 그대로");
  assert.equal(parseSheetMap(JSON.stringify({ 2025: "a" }), "old", DEC31_2359_KST).error, null, "지난해가 있으면 그 시트로(경고는 fallbackWarning)");
  assert.deepEqual(sheetForScript({ GOOGLE_SPREADSHEET_ID: "old", GOOGLE_SPREADSHEET_IDS: JSON.stringify({ 2027: "sheet-2027" }) }, [], DEC31_2359_KST).spreadsheetId, "old", "스크립트도 같음");
}

// ── 쓰기 시트: 1/1 00:00 KST에 바뀐다 ──
assert.equal(sheetIdForWrite(MAP, DEC31_2359_KST), 'sheet-2026');
assert.equal(sheetIdForWrite(MAP, JAN1_0000_KST), 'sheet-2027');
assert.equal(sheetIdForWrite(MAP, XMAS_KST), 'sheet-2026', '12월에 내년을 미리 넣어도 올해 시트에 쓴다');
assert.equal(fallbackWarning(MAP, JAN1_0000_KST), null);

// 매핑에 올해가 없으면 앞선 가장 최근 연도로 계속(경고), 내년 시트로는 넘어가지 않는다
assert.equal(writableYear({ 2026: 'a' }, JAN1_0000_KST), 2026);
assert.ok(fallbackWarning({ 2026: 'a' }, JAN1_0000_KST)?.includes('2026년 시트로 계속'));
assert.equal(writableYear({ 2025: 'a', 2026: 'b' }, at('2028-03-01T00:00:00Z')), 2026);
assert.throws(() => sheetIdForWrite({ 2027: 'next' }, DEC31_2359_KST), SheetYearNotFoundError, '내년만 있으면 쓰지 않는다');
assert.throws(() => sheetIdForWrite({}, DEC31_2359_KST), SheetYearNotFoundError);

// ── 읽기 시트 ──
assert.equal(sheetIdForRead(MAP, undefined, DEC31_2359_KST), 'sheet-2026');
assert.equal(sheetIdForRead(MAP, 2027, DEC31_2359_KST), 'sheet-2027', '12월에 내년 미리보기');
assert.equal(sheetIdForRead(MAP, 2026, JAN1_0000_KST), 'sheet-2026', '1월에 지난해 읽기');
assert.equal(sheetIdForRead({ 2026: 'a' }, 2027, JAN1_0000_KST), 'a', '올해를 지정하면 쓰기 시트(fallback 포함)');
assert.throws(() => sheetIdForRead(MAP, 2030, DEC31_2359_KST), (e) => e instanceof SheetYearNotFoundError && e.year === 2030);

// ── 날짜가 든 쓰기 ──
assert.equal(isWritableDate('2026-12-25', XMAS_KST), true, '평일 성탄절은 쓸 수 있다');
assert.equal(isWritableDate('2026-12-27', DEC31_2359_KST), true);
assert.equal(isWritableDate('2026-12-27', JAN1_0000_KST), false, '1/1 이후 지난해 날짜는 읽기 전용');
assert.equal(isWritableDate('2027-01-03', JAN1_0000_KST), true);
assert.equal(isWritableDate('2027-01-03', DEC31_2359_KST), false, '내년 날짜도 쓰지 않는다');

// ── ?year= ──
assert.equal(parseYearParam(null), null);
assert.equal(parseYearParam(''), null);
assert.equal(parseYearParam('2027'), 2027);
for (const bad of ['27', '2027a', ' 2027', '-2027']) assert.equal(parseYearParam(bad), 'invalid', bad);

// ── 스크립트 --year ──
assert.equal(yearArg([]), null);
assert.equal(yearArg(['--year', '2026']), 2026);
assert.equal(yearArg(['--apply', '--year=2027']), 2027);
assert.throws(() => yearArg(['--year', 'abc']));
assert.throws(() => yearArg(['--year']));
assert.deepEqual(withoutYearArg(['http://x', '--year', '2026', '--y']), ['http://x', '--y']);
assert.deepEqual(withoutYearArg(['--year=2026', 'a']), ['a']);

const ENV = { GOOGLE_SPREADSHEET_ID: 'old', GOOGLE_SPREADSHEET_IDS: BOTH };
assert.deepEqual(sheetForScript({ GOOGLE_SPREADSHEET_ID: 'old' }, [], JAN1_0000_KST), { year: 2027, spreadsheetId: 'old', warnings: [] }, '매핑 없으면 지금처럼');
assert.deepEqual(sheetForScript(ENV, [], DEC31_2359_KST), { year: 2026, spreadsheetId: 'sheet-2026', warnings: [] });
assert.deepEqual(sheetForScript(ENV, [], JAN1_0000_KST), { year: 2027, spreadsheetId: 'sheet-2027', warnings: [] }, '1월 비고 추가는 2027 시트');
assert.deepEqual(sheetForScript(ENV, ['--year', '2026'], JAN1_0000_KST).spreadsheetId, 'sheet-2026');
assert.equal(sheetForScript({ GOOGLE_SPREADSHEET_IDS: '{"2026":"a"}' }, [], JAN1_0000_KST).warnings.length, 1);
assert.equal(sheetForScript({ GOOGLE_SPREADSHEET_ID: 'old', GOOGLE_SPREADSHEET_IDS: 'oops' }, [], DEC31_2359_KST).spreadsheetId, 'old');
assert.throws(() => sheetForScript(ENV, ['--year', '2030'], DEC31_2359_KST), SheetYearNotFoundError);

// ── 앱의 읽기 시트: 매핑이 없으면 날짜 연도와 상관없이 한 시트(1/1~1/2 메인이 12/27을 읽어도 지금처럼)
{
  const legacy = parseSheetMap(undefined, 'old', JAN1_0000_KST);
  assert.equal(readSheetId(legacy, 2026, JAN1_0000_KST), 'old', '매핑 없음 + 지난해 날짜 → 기존 시트');
  assert.equal(readSheetId(legacy, 2030, JAN1_0000_KST), 'old');
  const broken = parseSheetMap('oops', 'old', JAN1_0000_KST);
  assert.equal(readSheetId(broken, 2026, JAN1_0000_KST), 'old', '깨진 매핑도 한 시트');
  const both = parseSheetMap(BOTH, 'old', JAN1_0000_KST);
  assert.equal(readSheetId(both, 2026, JAN1_0000_KST), 'sheet-2026', '1/1에 12/27 조회 → 2026 시트');
  assert.equal(readSheetId(both, undefined, JAN1_0000_KST), 'sheet-2027');
  assert.equal(readSheetId(parseSheetMap(BOTH, 'old', DEC31_2359_KST), 2027, DEC31_2359_KST), 'sheet-2027', '미리보기는 내년 시트');
  assert.throws(() => readSheetId(both, 2025, JAN1_0000_KST), SheetYearNotFoundError, '매핑이 있으면 없는 연도는 오류');
}

// ── 미리보기 연도: 매핑이 없으면 올해만, 매핑이 있으면 매핑에 있는 해
{
  const legacy = parseSheetMap(undefined, 'old', DEC31_2359_KST);
  assert.equal(hasSheetForYear(legacy, 2026, DEC31_2359_KST), true);
  assert.equal(hasSheetForYear(legacy, 2027, DEC31_2359_KST), false, '매핑 없이 내년 미리보기 안 됨');
  const both = parseSheetMap(BOTH, 'old', DEC31_2359_KST);
  assert.equal(hasSheetForYear(both, 2027, DEC31_2359_KST), true);
  assert.equal(hasSheetForYear(both, 2030, DEC31_2359_KST), false);
  assert.equal(hasSheetForYear(parseSheetMap('oops', 'old', DEC31_2359_KST), 2027, DEC31_2359_KST), false, '깨진 매핑');
}

// ── ID 생성: 1/1 00:30 KST(UTC로는 12/31)에 새해 연도로 만든다
const JAN1_0030_KST = at('2026-12-31T15:30:00Z');
assert.equal(generateStudentId(kstYear(JAN1_0030_KST), '1', '3', []), '2027-1-3-001');
assert.equal(generateTeacherId(kstYear(JAN1_0030_KST), []), 'T-2027-001');
assert.equal(generateStudentId(2027, '2', '', []), '2027-2-0-001', '반이 비면 0');
const ROWS = [{ ID: '2027-1-3-001' }, { ID: '2027-1-3-007' }, { ID: '2026-1-3-020' }, { ID: '2027-1-3-abc' }, {}];
assert.equal(generateStudentId(2027, '1', '3', ROWS), '2027-1-3-008', '같은 접두어 최대값+1');
assert.equal(generateTeacherId(2027, [{ ID: 'T-2027-009' }, { ID: 'T-2026-050' }]), 'T-2027-010');

console.log('verify-sheet-year: 모든 검사 통과');
