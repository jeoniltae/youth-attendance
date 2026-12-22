// 교적부 엑셀 저장용 순수 함수 — 시트에 접속하지 않고 파일도 쓰지 않는다.
// export-registry.mjs가 쓰고 verify-export-registry.mjs가 검사한다. 실제 학생 정보를 이 파일에 적지 않는다(public 저장소).
//
// 화면(교적부)과 숫자를 맞추려고 화면 유틸 .ts를 그대로 가져온다(Node 24 type stripping).
// 출석률·반기 집계는 /api/stats/rates와 같은 src/lib/attendance-count.ts를 쓴다.
// 세션·학년 비교도 화면처럼 시트 값 그대로 한다(공백을 지우지 않는다 — 화면에 없는 학생이 엑셀에 들어가지 않게).

import { isAbsolute, join, relative, sep } from 'node:path';
import { attendanceGrade } from '../src/lib/attendance-grade.ts';
import { countByMember, countServiceDays, ratesFromCounts, statsRanges } from '../src/lib/attendance-count.ts';
import { countSundays } from '../src/lib/date.ts';
import { formatPhoneDisplay, splitPhones } from '../src/lib/phone.ts';

export const SESSIONS = ['오전', '오후'];

/** 엑셀에 넣으려고 읽는 Students 머리글 — 하나라도 없으면 그 열이 전원 빈 칸이 되므로 실행 스크립트가 멈춘다 */
export const STUDENT_HEADERS = [
  'ID', 'Session', 'Grade', 'Class', 'Name', 'Phone', 'ParentPhone', 'Address',
  'Birthdate', 'School', 'Notes', '세례', 'gender',
];
export const ATTENDANCE_HEADERS = ['Date', 'StudentID', 'Status'];
export const GRADES = ['1', '2', '3', '새친구'];

/** 엑셀 머리글 — 교적부 화면(RegistryTable.tsx)의 컬럼 순서와 같다. verify가 화면 파일과 비교한다 */
export const COLUMNS = [
  '번호', '이름', '학년', '반', '성별', '학교', '생년월일', '연락처', '부모님 연락처',
  '주소', '세례', '상반기', '하반기', '출석률(1년기준)', '출석등급', '비고',
];

const norm = (v) => String(v ?? '').trim();

// ── 인자 ──

/** "2"·"2학년" → "2", "새친구" → "새친구". 모르는 값은 null */
function normalizeGrade(value) {
  const v = norm(value).replace(/학년$/, '');
  return GRADES.includes(v) ? v : null;
}

/**
 * 명령줄 인자 해석. 성공하면 { session, split, grades, byGrade }, 실패하면 { error }.
 * session: null이면 오전·오후 둘 다. grades: 빈 배열이면 전체(순서는 1→2→3→새친구로 맞춘다).
 * byGrade: 파일 안 시트를 학년별(1학년·2학년·3학년·새친구)로 나눈다. 파일마다 세션이 하나여야 해서
 * --split 또는 --session과 함께 쓴다.
 */
export function parseArgs(argv) {
  let session = null;
  let split = false;
  let grades = [];
  let byGrade = false;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--split') {
      split = true;
    } else if (arg === '--by-grade') {
      byGrade = true;
    } else if (arg === '--session') {
      const v = norm(argv[++i]).replace(/반$/, '');
      if (!SESSIONS.includes(v)) return { error: '--session은 오전 또는 오후입니다' };
      if (session) return { error: '--session은 한 번만 쓸 수 있습니다' };
      session = v;
    } else if (arg === '--grade') {
      const raw = norm(argv[++i]);
      const parts = raw.split(/[,·]/).map(normalizeGrade);
      if (!raw || parts.includes(null)) return { error: '--grade는 1·2·3·새친구를 쉼표로 이어 씁니다 (예: --grade 1,2)' };
      grades = [...grades, ...parts];
    } else {
      return { error: `모르는 인자입니다: ${arg}` };
    }
  }
  if (split && session) return { error: '--split은 오전·오후를 모두 뽑을 때만 씁니다 (--session과 함께 쓸 수 없음)' };
  if (byGrade && !split && !session) return { error: '--by-grade는 --split 또는 --session과 함께 씁니다 (파일마다 세션 하나)' };
  grades = GRADES.filter((g) => grades.includes(g));
  return { session, split, grades, byGrade };
}

// ── 집계 (/api/stats/rates와 같은 함수) ──

export { countByMember, countServiceDays };

/** today(YYYY-MM-DD, 한국 시간 오늘) 기준 1년 출석률·올해 상/하반기 집계. 라우트 GET과 같은 계산 */
export function computeStats(attendance, today) {
  const { yearAgo, firstHalf, secondHalf } = statsRanges(today);
  const half = ({ from, to }) => ({ total: countSundays(from, to), counts: countByMember(attendance, from, to) });
  return {
    rates: ratesFromCounts(countByMember(attendance, yearAgo, today), countServiceDays(attendance, yearAgo, today)),
    firstHalf: half(firstHalf),
    secondHalf: half(secondHalf),
  };
}

// ── 행 ──

// 학년 1→2→3→새친구 (화면 gradeSort와 같은 순위, 값 그대로 비교)
const gradeRank = (g) => (g === '새친구' ? 99 : parseInt(g, 10) || 98);

/** 화면 기본 정렬과 같게 학년 → 반(숫자) → 이름 */
export function sortStudents(rows) {
  return [...rows].sort(
    (a, b) =>
      gradeRank(a.Grade) - gradeRank(b.Grade) ||
      String(a.Class ?? '').localeCompare(String(b.Class ?? ''), 'ko', { numeric: true }) ||
      String(a.Name ?? '').localeCompare(String(b.Name ?? ''), 'ko'),
  );
}

// 비고 외 칸의 줄바꿈은 공백 하나로 — 화면(HTML)도 줄바꿈을 공백으로 보여 주고, 엑셀에서 옆 칸에 잘리지 않게
const oneLine = (v) => norm(v).replace(/\s*[\r\n]+\s*/g, ' ');
const phoneText = (v) => splitPhones(norm(v)).map(formatPhoneDisplay).join(', ');
// 화면은 "14/26"이지만 엑셀은 "14주/26주" — 사용자 요청(2026-12-11), 엑셀만 다르다
const halfText = (count, stats) => (stats.total > 0 ? `${count}주/${stats.total}주` : '');

/**
 * Students 시트 행 하나 → 엑셀 한 줄(COLUMNS 순서). 빈 값은 빈 문자열.
 * 출석률만 숫자(정수 %)이고 나머지는 글자다.
 */
export function toExportRow(row, stats, number) {
  const id = row.ID;
  const grade = row.Grade ?? '';
  const rate = stats.rates[id] ?? 0;
  const cls = oneLine(row.Class);
  return [
    number,
    oneLine(row.Name),
    oneLine(grade),
    cls ? `${cls}반` : '',
    oneLine(row.gender),
    oneLine(row.School),
    oneLine(row.Birthdate),
    phoneText(row.Phone),
    phoneText(row.ParentPhone),
    oneLine(row.Address),
    oneLine(row['세례']),
    halfText(stats.firstHalf.counts[id] ?? 0, stats.firstHalf),
    halfText(stats.secondHalf.counts[id] ?? 0, stats.secondHalf),
    rate,
    grade === '새친구' ? '새친구' : attendanceGrade(rate),
    String(row.Notes ?? '').replace(/\r\n?/g, '\n').trim(),
  ];
}

// ── 엑셀 시트 ──

const RATE_COL = COLUMNS.indexOf('출석률(1년기준)') + 1;
const NUMBER_COL = COLUMNS.indexOf('번호') + 1;
const NOTES_COL = COLUMNS.indexOf('비고') + 1;

// 열 너비 — 한글 등 넓은 글자는 2칸으로 센다. 여러 줄이면 가장 긴 줄 기준
const textWidth = (v) =>
  Math.max(...String(v).split('\n').map((line) => [...line].reduce((n, ch) => n + (ch.charCodeAt(0) > 0xff ? 2 : 1), 0)));

/**
 * 넘겨받은 ExcelJS Workbook에 시트 하나를 더한다(이 파일은 exceljs를 import하지 않는다).
 * 머리글 굵게, 첫 행·번호·이름 열 고정, 자동 필터, 출석률은 0~1 숫자에 % 서식, 나머지는 텍스트 형식.
 * 비고 외 열은 가로·세로 가운데, 비고는 왼쪽·위 + 줄바꿈(여러 줄 비고로 행이 높아져도 다른 열은 가운데).
 */
export function addSheet(workbook, { name, rows }) {
  const ws = workbook.addWorksheet(name, { views: [{ state: 'frozen', xSplit: 2, ySplit: 1 }] });
  ws.addRow(COLUMNS).font = { bold: true };
  for (const row of rows) {
    const r = ws.addRow(row.map((v, i) => (i + 1 === RATE_COL ? v / 100 : v)));
    r.getCell(RATE_COL).numFmt = '0%';
  }
  COLUMNS.forEach((header, i) => {
    const column = ws.getColumn(i + 1);
    // 번호·출석률 외에는 텍스트 형식 — 사람이 셀을 고칠 때도 연락처 앞자리 0·생년월일이 바뀌지 않게
    if (i + 1 !== NUMBER_COL && i + 1 !== RATE_COL) column.numFmt = '@';
    const widest = Math.max(textWidth(header), ...rows.map((row) => textWidth(i + 1 === RATE_COL ? `${row[i]}%` : row[i])));
    column.width = Math.min(40, Math.max(6, widest + 2));
    column.alignment =
      i + 1 === NOTES_COL ? { wrapText: true, vertical: 'top' } : { horizontal: 'center', vertical: 'middle' };
  });
  ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: COLUMNS.length } };
  return ws;
}

// ── 파일 ──

/** 학년 표기 — ["2"] → "2학년", ["1","2"] → "1·2학년", ["2","새친구"] → "2학년·새친구" */
function gradeLabel(grades) {
  const nums = grades.filter((g) => g !== '새친구');
  const parts = [];
  if (nums.length) parts.push(`${nums.join('·')}학년`);
  if (grades.includes('새친구')) parts.push('새친구');
  return parts.join('·');
}

/** dir이 저장소 밖인지 — update-student-notes.mjs와 같은 검사('..x'처럼 점 두 개로 시작하는 저장소 안 폴더를 밖으로 착각하지 않게) */
export function isOutsideRepo(dir, repoRoot) {
  const rel = relative(repoRoot, dir);
  return isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`);
}

/**
 * 저장할 전체 경로 목록. 하나라도 이미 있으면 { error } — 아무 파일도 쓰지 않게 쓰기 전에 한 번에 본다.
 * exists는 경로 → boolean (실행 스크립트는 fs.existsSync를 넘긴다)
 */
export function planPaths(dir, files, exists) {
  const paths = files.map((f) => join(dir, f.fileName));
  const taken = files.filter((_, i) => exists(paths[i])).map((f) => f.fileName);
  if (taken.length) return { error: `바탕화면에 같은 이름의 파일이 있습니다: ${taken.join(', ')}` };
  return { paths };
}

/** 교적부[_세션][_학년][_학년별]_YYYY-MM-DD.xlsx */
export function fileNameFor({ session, grades, today, byGrade = false }) {
  const parts = ['교적부'];
  if (session) parts.push(session);
  if (grades.length) parts.push(gradeLabel(grades));
  if (byGrade) parts.push('학년별');
  parts.push(today);
  return `${parts.join('_')}.xlsx`;
}

/**
 * 쓸 파일 목록을 만든다. 실패하면 { error }.
 * 성공: { files: [{ fileName, sheets: [{ name, rows }] }], counts: [{ session, count }] }
 * - 범위 전체가 0명이면 실패
 * - 한 파일 방식: 0명인 세션도 머리글만 있는 시트로 둔다
 * - 따로 방식(split): 0명인 세션은 파일을 만들지 않는다
 * - 학년별(byGrade): 파일마다 세션 하나, 시트는 학년마다(0명 학년도 머리글만 두고, 번호는 시트마다 1부터).
 *   학년 범위를 고르지 않았는데 학년 값이 1·2·3·새친구가 아닌 학생이 있으면 '기타' 시트에 넣는다(빠지지 않게)
 */
export function buildExport({ students, attendance, today, session, grades, split, byGrade = false }) {
  const stats = computeStats(attendance, today);
  const sessions = session ? [session] : SESSIONS;

  const perSession = sessions.map((s) => {
    const picked = students.filter(
      (r) => r.Session === s && (grades.length === 0 || grades.includes(r.Grade)),
    );
    const sorted = sortStudents(picked);
    const rows = sorted.map((r, i) => toExportRow(r, stats, i + 1));
    return { session: s, rows, sorted };
  });

  // 학년별 시트 — 정렬된 명단을 학년마다 나눠 번호를 다시 1부터 매긴다
  const gradeSheets = (sorted) => {
    const toRows = (list) => list.map((r, i) => toExportRow(r, stats, i + 1));
    const sheets = (grades.length ? grades : GRADES).map((g) => ({
      name: g === '새친구' ? '새친구' : `${g}학년`,
      rows: toRows(sorted.filter((r) => r.Grade === g)),
    }));
    const others = sorted.filter((r) => !GRADES.includes(r.Grade));
    if (others.length) sheets.push({ name: '기타', rows: toRows(others) });
    return sheets;
  };

  const counts = perSession.map(({ session: s, rows }) => ({ session: s, count: rows.length }));
  if (counts.every((c) => c.count === 0)) return { error: '범위에 맞는 학생이 없습니다' };

  const files = split
    ? perSession
        .filter(({ rows }) => rows.length > 0)
        .map(({ session: s, rows, sorted }) => ({
          fileName: fileNameFor({ session: s, grades, today, byGrade }),
          sheets: byGrade ? gradeSheets(sorted) : [{ name: s, rows }],
        }))
    : [
        {
          fileName: fileNameFor({ session, grades, today, byGrade }),
          sheets: byGrade
            ? gradeSheets(perSession[0].sorted)
            : perSession.map(({ session: s, rows }) => ({ name: s, rows })),
        },
      ];

  return { files, counts };
}
