// 교적부 엑셀 저장 lib 검사 (시트 접근 없음, 더미 데이터만, 파일을 쓰지 않음)
// 실행: node scripts/verify-export-registry.mjs

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import {
  COLUMNS, STUDENT_HEADERS, addSheet, buildExport, computeStats, countByMember, countServiceDays, fileNameFor,
  isOutsideRepo, parseArgs, planPaths, sortStudents, toExportRow,
} from './export-registry-lib.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const results = [];
function check(name, fn) {
  try {
    fn();
    results.push([name, null]);
  } catch (e) {
    results.push([name, e]);
  }
}

const student = (over) => ({
  ID: 'x', Session: '오전', Grade: '1', Class: '1', Name: '홍길동', Phone: '', ParentPhone: '',
  Address: '', Birthdate: '', School: '', Teacher: '', Notes: '', '출석률': '', '세례': '', gender: '',
  ...over,
});
const att = (Date, StudentID, Status = '출석') => ({ Date, StudentID, Status });
const col = (name) => COLUMNS.indexOf(name);

// 일요일 수를 하루씩 세서 구한다 — countSundays와 다른 방법으로 기대값을 만든다
function sundaysByLoop(from, to) {
  let n = 0;
  for (let d = new Date(`${from}T00:00:00Z`); d <= new Date(`${to}T00:00:00Z`); d.setUTCDate(d.getUTCDate() + 1)) {
    if (d.getUTCDay() === 0) n++;
  }
  return n;
}

const TODAY = '2026-12-11';

// ── 컬럼 ──
check('머리글 순서가 교적부 화면(RegistryTable.tsx)과 같다', () => {
  const src = readFileSync(join(REPO_ROOT, 'src/components/registry/RegistryTable.tsx'), 'utf8');
  const headers = [...src.matchAll(/header: "([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(COLUMNS, headers);
});

// ── 집계 ──
const attendance = [
  att('2025-12-07', 'A'), // 1년 범위 밖(직전 주일)
  att('2025-12-14', 'A'), // 1년 범위 첫 주일 — 포함
  att('2026-11-01', 'A'), att('2026-11-01', 'A'), // 같은 날 중복 → 1회
  att('2026-11-08', 'A'), att('2026-11-15', 'A'), att('2026-11-22', 'A'),
  att('2026-11-01', 'B'),
  att('2026-11-01', 'C'), att('2026-11-08', 'C'),
  att('2026-11-29', 'D', '결석'), // 출석이 아닌 행 — 날짜·인원 모두 세지 않음
  att('2026-03-01', 'E'), att('2026-03-08', 'E'),
  att('2026-11-01', ''), // StudentID 없음 — 인원으로 세지 않음
];

check('예배일 수: 출석 행이 있는 주일만, 1년 전 당일 포함', () => {
  assert.equal(countServiceDays(attendance, '2025-12-11', TODAY), 7);
  // 1년 전 당일(2025-12-07)이 주일이면 그날도 센다
  assert.equal(countServiceDays(attendance, '2025-12-07', '2026-12-07'), 8);
  assert.equal(countByMember(attendance, '2025-12-07', '2026-12-07').A, 6);
});
check('인원별 출석: 같은 날 중복 1회, 결석 행·빈 ID 제외', () => {
  assert.deepEqual(countByMember(attendance, '2025-12-11', TODAY), { A: 5, B: 1, C: 2, E: 2 });
});

const stats = computeStats(attendance, TODAY);
check('1년 출석률: 정수 % 반올림, 기록 없는 인원은 키 없음', () => {
  assert.deepEqual(stats.rates, { A: 71, B: 14, C: 29, E: 29 }); // 5/7, 1/7, 2/7, 2/7
});
check('반기 분모는 그 반기 일요일 수, 횟수는 올해만', () => {
  assert.equal(stats.firstHalf.total, sundaysByLoop('2026-01-01', '2026-06-30'));
  assert.equal(stats.secondHalf.total, sundaysByLoop('2026-07-01', '2026-12-31'));
  assert.deepEqual(stats.firstHalf.counts, { E: 2 });
  assert.deepEqual(stats.secondHalf.counts, { A: 4, B: 1, C: 2 });
});
check('출석 기록 0건이면 출석률 없음 → 전원 0%·장결', () => {
  const empty = computeStats([], TODAY);
  assert.deepEqual(empty.rates, {});
  const row = toExportRow(student({ ID: 'A' }), empty, 1);
  assert.equal(row[col('출석률(1년기준)')], 0);
  assert.equal(row[col('출석등급')], '장결');
});

// ── 행 ──
check('출석등급 경계 0·1·21·22·81·82·100%, 새친구는 출석률과 상관없이 새친구', () => {
  const rates = { a: 0, b: 1, c: 21, d: 22, e: 81, f: 82, g: 100, n: 100 };
  const s = { rates, firstHalf: { total: 26, counts: {} }, secondHalf: { total: 26, counts: {} } };
  const grade = (id, g = '1') => toExportRow(student({ ID: id, Grade: g }), s, 1)[col('출석등급')];
  assert.deepEqual(['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => grade(id)), ['장결', '하', '하', '중', '중', '상', '상']);
  assert.equal(grade('n', '새친구'), '새친구');
});

check('셀 값: 번호·반·반기 n주/N주·출석률 숫자·빈 값은 빈 칸·비고 줄바꿈', () => {
  const row = toExportRow(
    student({ ID: 'A', Class: '3', Name: ' 홍길동 ', Birthdate: '2009-01-01', Notes: '첫 줄\r\n둘째 줄' }),
    stats,
    7,
  );
  assert.equal(row.length, COLUMNS.length);
  assert.equal(row[col('번호')], 7);
  assert.equal(row[col('이름')], '홍길동');
  assert.equal(row[col('반')], '3반');
  assert.equal(row[col('생년월일')], '2009-01-01');
  assert.equal(row[col('상반기')], `0주/${stats.firstHalf.total}주`);
  assert.equal(row[col('하반기')], `4주/${stats.secondHalf.total}주`);
  assert.equal(row[col('출석률(1년기준)')], 71);
  assert.equal(row[col('출석등급')], '중');
  assert.equal(row[col('주소')], '');
  assert.equal(row[col('비고')], '첫 줄\n둘째 줄');
  assert.equal(toExportRow(student({ Class: '' }), stats, 1)[col('반')], '');
});

check('반기 분모가 0이면 빈 칸', () => {
  const s = { rates: {}, firstHalf: { total: 0, counts: {} }, secondHalf: { total: 0, counts: {} } };
  assert.equal(toExportRow(student({}), s, 1)[col('상반기')], '');
});

check('연락처: 하이픈 넣기, 여러 번호(쉼표·줄바꿈)는 ", "로, 번호가 아닌 값은 그대로', () => {
  const row = toExportRow(
    student({ Phone: '01000000000', ParentPhone: '010-0000-0000(모)\n01011112222(부)' }),
    stats,
    1,
  );
  assert.equal(row[col('연락처')], '010-0000-0000');
  assert.equal(row[col('부모님 연락처')], '010-0000-0000(모), 010-1111-2222(부)');
  assert.equal(toExportRow(student({ Phone: '휴대폰없음' }), stats, 1)[col('연락처')], '휴대폰없음');
});

check('정렬: 학년 1→2→3→새친구, 반은 숫자 순, 이름 가나다', () => {
  const rows = [
    student({ Grade: '새친구', Class: '', Name: '가' }),
    student({ Grade: '2', Class: '10', Name: '나' }),
    student({ Grade: '2', Class: '2', Name: '다' }),
    student({ Grade: '1', Class: '1', Name: '하' }),
    student({ Grade: '1', Class: '1', Name: '김' }),
  ];
  assert.deepEqual(sortStudents(rows).map((r) => r.Name), ['김', '하', '다', '나', '가']);
});

// ── 인자 ──
check('인자: 기본은 오전·오후 둘 다, 한 파일, 전체 학년', () => {
  assert.deepEqual(parseArgs([]), { session: null, split: false, grades: [], byGrade: false });
});
check('인자: 세션·따로·학년 여럿(표기 섞임, 중복, 순서)', () => {
  assert.deepEqual(parseArgs(['--session', '오후']), { session: '오후', split: false, grades: [], byGrade: false });
  assert.deepEqual(parseArgs(['--session', '오후반']), { session: '오후', split: false, grades: [], byGrade: false });
  assert.deepEqual(parseArgs(['--split', '--grade', '2학년']), { session: null, split: true, grades: ['2'], byGrade: false });
  assert.deepEqual(parseArgs(['--grade', '새친구,2,1학년,2']), { session: null, split: false, grades: ['1', '2', '새친구'], byGrade: false });
  assert.deepEqual(parseArgs(['--grade', '1', '--grade', '3']), { session: null, split: false, grades: ['1', '3'], byGrade: false });
});
check('인자: 잘못된 값·조합은 거절', () => {
  for (const argv of [
    ['--grade', '4'], ['--grade', ''], ['--grade'], ['--session', '저녁'], ['--session'],
    ['--split', '--session', '오전'], ['--session', '오전', '--session', '오후'], ['--all'], ['2학년'],
    ['--by-grade'], ['--by-grade', '--grade', '1'],
  ]) {
    assert.ok(parseArgs(argv).error, argv.join(' '));
  }
});

// ── 파일 ──
check('파일 이름: 범위 표기', () => {
  const f = (session, grades) => fileNameFor({ session, grades, today: TODAY });
  assert.equal(f(null, []), '교적부_2026-12-11.xlsx');
  assert.equal(f('오후', []), '교적부_오후_2026-12-11.xlsx');
  assert.equal(f(null, ['2']), '교적부_2학년_2026-12-11.xlsx');
  assert.equal(f('오후', ['1', '2']), '교적부_오후_1·2학년_2026-12-11.xlsx');
  assert.equal(f('오후', ['새친구']), '교적부_오후_새친구_2026-12-11.xlsx');
  assert.equal(f(null, ['2', '새친구']), '교적부_2학년·새친구_2026-12-11.xlsx');
});

const roster = [
  student({ ID: 'A', Session: '오전', Grade: '2', Name: '홍길동' }),
  student({ ID: 'B', Session: '오후', Grade: '2', Name: '김철수' }),
  student({ ID: 'C', Session: '오후', Grade: '1', Name: '이영희' }),
  student({ ID: 'N', Session: '오후', Grade: '새친구', Class: '', Name: '박민수' }),
  student({ ID: 'Z', Session: '', Grade: '1', Name: '세션없음' }), // 화면처럼 어느 세션에도 안 나온다
];
const build = (opts) => buildExport({ students: roster, attendance, today: TODAY, session: null, grades: [], split: false, ...opts });

check('기본: 한 파일에 오전·오후 시트, 번호는 시트마다 1부터', () => {
  const r = build({});
  assert.equal(r.files.length, 1);
  assert.equal(r.files[0].fileName, '교적부_2026-12-11.xlsx');
  assert.deepEqual(r.files[0].sheets.map((s) => s.name), ['오전', '오후']);
  assert.deepEqual(r.counts, [{ session: '오전', count: 1 }, { session: '오후', count: 3 }]);
  assert.deepEqual(r.files[0].sheets[1].rows.map((x) => x[0]), [1, 2, 3]);
});
check('세션만: 그 세션 시트 하나', () => {
  const r = build({ session: '오후' });
  assert.equal(r.files[0].fileName, '교적부_오후_2026-12-11.xlsx');
  assert.deepEqual(r.files[0].sheets.map((s) => s.name), ['오후']);
});
check('학년 + 따로: 세션별 파일, 각 파일에 그 학년만', () => {
  const r = build({ grades: ['2'], split: true });
  assert.deepEqual(r.files.map((f) => f.fileName), ['교적부_오전_2학년_2026-12-11.xlsx', '교적부_오후_2학년_2026-12-11.xlsx']);
  assert.deepEqual(r.files.map((f) => f.sheets[0].rows.map((x) => x[col('이름')])), [['홍길동'], ['김철수']]);
});
check('일부 세션 0명: 한 파일은 머리글만 있는 시트, 따로는 그 파일 없음', () => {
  const one = build({ grades: ['새친구'] });
  assert.deepEqual(one.files[0].sheets.map((s) => s.rows.length), [0, 1]);
  assert.deepEqual(one.counts, [{ session: '오전', count: 0 }, { session: '오후', count: 1 }]);
  const split = build({ grades: ['새친구'], split: true });
  assert.deepEqual(split.files.map((f) => f.fileName), ['교적부_오후_새친구_2026-12-11.xlsx']);
});
check('범위 전체 0명이면 실패', () => {
  assert.ok(build({ grades: ['3'] }).error);
  assert.ok(build({ session: '오전', grades: ['새친구'] }).error);
});
check('범위는 행만 거른다 — 출석률은 범위와 상관없이 같다', () => {
  const all = build({}).files[0].sheets[1].rows.find((x) => x[col('이름')] === '김철수');
  const only = build({ session: '오후', grades: ['2'] }).files[0].sheets[0].rows[0];
  assert.equal(only[col('출석률(1년기준)')], all[col('출석률(1년기준)')]);
  assert.equal(only[col('출석률(1년기준)')], 14);
});

// ── 학년별 시트 (2026-12-22) ──
check('인자: --by-grade는 --split 또는 --session과 함께', () => {
  assert.deepEqual(parseArgs(['--split', '--by-grade']), { session: null, split: true, grades: [], byGrade: true });
  assert.deepEqual(parseArgs(['--session', '오후', '--by-grade']), { session: '오후', split: false, grades: [], byGrade: true });
});
check('학년별 + 따로: 세션별 파일, 시트는 1학년·2학년·3학년·새친구(0명도 머리글만), 번호는 시트마다 1부터', () => {
  const extra = [...roster, student({ ID: 'D', Session: '오후', Grade: '1', Name: '최영수' })];
  const r = buildExport({ students: extra, attendance, today: TODAY, session: null, grades: [], split: true, byGrade: true });
  assert.deepEqual(r.files.map((f) => f.fileName), ['교적부_오전_학년별_2026-12-11.xlsx', '교적부_오후_학년별_2026-12-11.xlsx']);
  for (const f of r.files) assert.deepEqual(f.sheets.map((s) => s.name), ['1학년', '2학년', '3학년', '새친구']);
  const pm = r.files[1].sheets;
  assert.deepEqual(pm.map((s) => s.rows.map((x) => x[col('이름')])), [['이영희', '최영수'], ['김철수'], [], ['박민수']]);
  assert.deepEqual(pm[0].rows.map((x) => x[0]), [1, 2]);
  assert.deepEqual(pm[1].rows.map((x) => x[0]), [1]);
  assert.deepEqual(r.counts, [{ session: '오전', count: 1 }, { session: '오후', count: 4 }]);
});
check('학년별: 학년 범위를 고르면 그 학년 시트만, 학년 값이 목록 밖이면 기타 시트(빠지는 학생 없음)', () => {
  const r = build({ session: '오후', grades: ['1', '2'], byGrade: true });
  assert.equal(r.files[0].fileName, '교적부_오후_1·2학년_학년별_2026-12-11.xlsx');
  assert.deepEqual(r.files[0].sheets.map((s) => s.name), ['1학년', '2학년']);
  const odd = [...roster, student({ ID: 'E', Session: '오후', Grade: '', Name: '학년없음' })];
  const o = buildExport({ students: odd, attendance, today: TODAY, session: '오후', grades: [], split: false, byGrade: true });
  assert.deepEqual(o.files[0].sheets.map((s) => s.name), ['1학년', '2학년', '3학년', '새친구', '기타']);
  assert.deepEqual(o.files[0].sheets[4].rows.map((x) => x[col('이름')]), ['학년없음']);
  assert.equal(o.files[0].sheets.reduce((n, s) => n + s.rows.length, 0), o.counts[0].count);
});

// ── 리뷰 수정 (2026-12-11) ──
check('엑셀이 읽는 Students 머리글은 모두 필수 목록(STUDENT_HEADERS)에 있다', () => {
  const read = new Set();
  const spy = (base) => new Proxy(base, { get: (o, k) => (typeof k === 'string' && read.add(k), o[k]) });
  const rows = [spy(student({ ID: 'A', Session: '오전' })), spy(student({ ID: 'B', Session: '오전', Grade: '2' }))];
  buildExport({ students: rows, attendance, today: TODAY, session: null, grades: ['1', '2'], split: false });
  const extra = [...read].filter((k) => !STUDENT_HEADERS.includes(k));
  assert.deepEqual(extra, []);
  for (const h of ['Phone', 'ParentPhone', 'Address', 'gender', '세례', 'Notes']) assert.ok(read.has(h), h);
});
check('세션·학년은 화면처럼 시트 값 그대로 비교한다 (공백이 붙은 값은 거르지 않음)', () => {
  const rows = [
    student({ ID: 'P', Session: '오후', Grade: '1', Name: '홍길동' }),
    student({ ID: 'Q', Session: '오후 ', Grade: '1', Name: '김철수' }), // 화면 명단에 안 나온다
    student({ ID: 'R', Session: '오후', Grade: '새친구 ', Name: '이영희' }), // 출석 기록 없음 → 0% // 화면은 새친구로 보지 않는다
  ];
  const r = buildExport({ students: rows, attendance, today: TODAY, session: '오후', grades: [], split: false });
  const names = r.files[0].sheets[0].rows.map((x) => x[col('이름')]);
  assert.deepEqual(names, ['홍길동', '이영희']);
  assert.equal(r.files[0].sheets[0].rows[1][col('출석등급')], '장결');
  assert.equal(buildExport({ students: rows, attendance, today: TODAY, session: '오후', grades: ['새친구'], split: false }).error, '범위에 맞는 학생이 없습니다');
});
check('비고 외 칸의 줄바꿈은 공백 하나로, 비고는 줄바꿈 유지', () => {
  const row = toExportRow(student({ Address: '어딘가로 1\r\n 101동 202호', School: '가\n나', Notes: '첫\n둘' }), stats, 1);
  assert.equal(row[col('주소')], '어딘가로 1 101동 202호');
  assert.equal(row[col('학교')], '가 나');
  assert.equal(row[col('비고')], '첫\n둘');
});
check('출석률 집계는 /api/stats/rates와 같은 src/lib/attendance-count.ts를 쓴다', () => {
  const route = readFileSync(join(REPO_ROOT, 'src/app/api/stats/rates/route.local.ts'), 'utf8');
  assert.match(route, /from '@\/lib\/attendance-count'/);
  assert.doesNotMatch(route, /function countByMember|function countServiceDays/);
  const lib = readFileSync(join(REPO_ROOT, 'scripts/export-registry-lib.mjs'), 'utf8');
  assert.match(lib, /from '\.\.\/src\/lib\/attendance-count\.ts'/);
  assert.doesNotMatch(lib, /function countByMember|function countServiceDays/);
});

// ── 저장 위치 ──
check('저장소 안 경로는 거절, 밖은 허용', () => {
  assert.equal(isOutsideRepo(REPO_ROOT, REPO_ROOT), false);
  assert.equal(isOutsideRepo(join(REPO_ROOT, 'docs'), REPO_ROOT), false);
  assert.equal(isOutsideRepo(join(REPO_ROOT, '..x'), REPO_ROOT), false);
  assert.equal(isOutsideRepo(resolve(REPO_ROOT, '..'), REPO_ROOT), true);
  assert.equal(isOutsideRepo(resolve(REPO_ROOT, '../other'), REPO_ROOT), true);
});
check('같은 이름 파일이 하나라도 있으면 경로를 주지 않는다', () => {
  const files = [{ fileName: 'a.xlsx' }, { fileName: 'b.xlsx' }];
  const dir = resolve(REPO_ROOT, '..');
  assert.deepEqual(planPaths(dir, files, () => false).paths, [join(dir, 'a.xlsx'), join(dir, 'b.xlsx')]);
  const taken = planPaths(dir, files, (p) => p.endsWith('b.xlsx'));
  assert.equal(taken.paths, undefined);
  assert.match(taken.error, /b\.xlsx/);
});

// ── 엑셀 시트 (메모리에서 쓰고 다시 읽는다, 파일 없음) ──
{
  const workbook = new ExcelJS.Workbook();
  const rows = build({ session: '오후' }).files[0].sheets[0].rows;
  rows[0][col('비고')] = '첫 줄\n둘째 줄';
  addSheet(workbook, { name: '오후', rows });
  addSheet(workbook, { name: '오전', rows: [] });
  const back = new ExcelJS.Workbook();
  await back.xlsx.load(await workbook.xlsx.writeBuffer());
  const ws = back.getWorksheet('오후');
  const cell = (r, name) => ws.getRow(r).getCell(col(name) + 1);

  check('xlsx: 머리글 굵게·순서, 첫 행·번호·이름 열 고정, 자동 필터', () => {
    assert.deepEqual(ws.getRow(1).values.slice(1), COLUMNS);
    assert.equal(ws.getRow(1).font?.bold, true);
    assert.equal(ws.views[0].state, 'frozen');
    assert.equal(ws.views[0].xSplit, 2);
    assert.equal(ws.views[0].ySplit, 1);
    assert.ok(ws.autoFilter);
  });
  check('xlsx: 연락처·생년월일은 글자, 출석률은 0~1 숫자 + % 서식, 번호는 숫자', () => {
    const r = rows.findIndex((x) => x[col('이름')] === '김철수') + 2;
    assert.equal(cell(r, '번호').value, r - 1);
    assert.equal(cell(r, '출석률(1년기준)').value, 0.14);
    assert.equal(cell(r, '출석률(1년기준)').numFmt, '0%');
    assert.equal(cell(r, '연락처').numFmt, '@');
    assert.equal(cell(r, '생년월일').numFmt, '@');
    assert.equal(typeof cell(r, '반').value, 'string');
  });
  check('xlsx: 비고 외 열은 머리글까지 가로·세로 가운데, 비고는 가운데가 아님', () => {
    for (const name of COLUMNS.filter((c) => c !== '비고')) {
      for (const r of [1, 2]) {
        assert.equal(cell(r, name).alignment?.horizontal, 'center', `${name} ${r}행`);
        assert.equal(cell(r, name).alignment?.vertical, 'middle', `${name} ${r}행`);
      }
    }
    assert.notEqual(cell(2, '비고').alignment?.horizontal, 'center');
  });
  check('xlsx: 비고 줄바꿈 유지·셀 안 줄바꿈, 빈 세션은 머리글만', () => {
    assert.equal(cell(2, '비고').value, '첫 줄\n둘째 줄');
    assert.equal(cell(2, '비고').alignment?.wrapText, true);
    assert.equal(cell(2, '비고').alignment?.vertical, 'top');
    assert.equal(back.getWorksheet('오전').rowCount, 1);
  });
}

// ── 결과 ──
const failed = results.filter(([, e]) => e);
for (const [name, e] of failed) console.error(`실패: ${name}\n  ${e.message.split('\n')[0]}`);
console.log(`통과 ${results.length - failed.length} / ${results.length}`);
process.exit(failed.length ? 1 : 0);
