// 새해 스프레드시트 준비·검사 — ⚠️ 실시트에 접속하고, --apply를 주면 새해 시트를 고친다. 사람이 로컬에서 실행한다.
// 지난해(from) 시트는 읽기만 한다. 쓰는 곳은 새해(to) 시트뿐이고, 기본은 dry-run(보고만)이다.
// 시트 ID는 .env.local의 GOOGLE_SPREADSHEET_IDS(연도→ID JSON)에서 고른다 — 새해 연도를 먼저 넣어 둔다.
// 화면에는 시트 제목만 보이고 ID는 출력하지 않는다. 절차: docs/yearly-sheet-operation.md
//
// 실행:
//   node scripts/prepare-next-year.mjs                    올해 → 내년 이월 계획 보기 (dry-run)
//   node scripts/prepare-next-year.mjs --apply            이월해서 새해 시트에 쓰기 (새해 시트가 비어 있을 때만)
//   node scripts/prepare-next-year.mjs --fill-ids [--apply] [--allow-empty-class]
//                                                         새해 시트의 빈 ID만 채우기 (반 편성 뒤)
//   node scripts/prepare-next-year.mjs --import-classes <엑셀 경로> [--apply] [--add-new]
//                                                         표준 반 편성 엑셀을 새해 시트에 반영 (빈 반만 채움)
//                                                         엑셀 열: 세션 · 학년 · 반 · 이름 · 구분(학생/교사) · 역할(담임/부담임) · 팀(선택)
//                                                         --add-new: 엑셀에만 있는 사람을 ID 빈 새 행으로 추가 (뒤이어 --fill-ids)
//   node scripts/prepare-next-year.mjs --check            새해 시트 검사 (실패 시 종료 코드 1)
//   --from 2026 --to 2027                                 연도 직접 지정 (1월에는 필수)

import { readFileSync } from 'node:fs';
import ExcelJS from 'exceljs';
import { google } from 'googleapis';
import { SHEET_HEADERS, SHEET_NAMES, compareHeaders } from './sheet-schema.mjs';
import {
  checkSheet,
  fillIds,
  objectsToRows,
  parseClassSheet,
  planClassImport,
  promoteStudents,
  resetTeachers,
  rowsToObjects,
} from './prepare-next-year-lib.mjs';
import { kstYear, parseSheetMap, sheetIdForRead } from '../src/lib/sheet-year.ts';

// .env.local 파싱 (dotenv 없이 — KEY=VALUE, 따옴표 제거, 주석 무시)
function loadEnvLocal() {
  const text = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
  const env = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    const key = trimmed.slice(0, eq).trim();
    let value = trimmed.slice(eq + 1).trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    env[key] = value;
  }
  return env;
}

function fail(message) {
  console.error(`중단: ${message}`);
  process.exit(1);
}

function parseArgs(argv) {
  const flags = new Set();
  const values = {};
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--from' || arg === '--to') {
      const v = argv[i + 1];
      if (!/^\d{4}$/.test(v ?? '')) fail(`${arg} 뒤에 4자리 연도가 필요합니다`);
      values[arg.slice(2)] = Number(v);
      i++;
    } else if (arg === '--import-classes') {
      const v = argv[i + 1];
      if (!v || v.startsWith('--')) fail('--import-classes 뒤에 엑셀 파일 경로가 필요합니다');
      values.importClasses = v;
      i++;
    } else if (['--apply', '--fill-ids', '--check', '--allow-empty-class', '--add-new', '--help'].includes(arg)) {
      flags.add(arg.slice(2));
    } else {
      fail(`알 수 없는 인자 '${arg}' — --help로 사용법 확인`);
    }
  }
  return { flags, values };
}

const now = new Date();
const { flags, values } = parseArgs(process.argv.slice(2));
if (flags.has('help')) {
  console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n').filter((l) => l.startsWith('//')).join('\n'));
  process.exit(0);
}
if ([flags.has('fill-ids'), flags.has('check'), values.importClasses !== undefined].filter(Boolean).length > 1) {
  fail('--fill-ids·--check·--import-classes는 따로 실행합니다');
}
if (flags.has('add-new') && values.importClasses === undefined) fail('--add-new는 --import-classes와 함께 씁니다');

// 1월에는 "올해 → 내년"이 이미 지난 일이라 기본값을 쓰지 않는다(새해 시트를 다시 덮어쓰는 실수 방지)
const isJanuary = new Date(now.getTime() + 9 * 3600 * 1000).getUTCMonth() === 0;
if (isJanuary && values.from === undefined && values.to === undefined) {
  fail('1월에는 --from·--to를 직접 지정합니다 (예: --from 2026 --to 2027)');
}
const toYear = values.to ?? (values.from ?? kstYear(now)) + 1;
const fromYear = values.from ?? toYear - 1;
if (toYear !== fromYear + 1) fail(`--to(${toYear})는 --from(${fromYear}) 다음 해여야 합니다`);

const env = loadEnvLocal();
const { map, error } = parseSheetMap(env.GOOGLE_SPREADSHEET_IDS, env.GOOGLE_SPREADSHEET_ID, now);
if (error) fail(`.env.local의 GOOGLE_SPREADSHEET_IDS를 읽지 못했습니다 — ${error}`);
const toId = map[toYear];
if (!toId) fail(`.env.local의 GOOGLE_SPREADSHEET_IDS에 ${toYear}년 시트가 없습니다 — 새 스프레드시트를 만들고 ID를 넣어 주세요`);
let fromId = '';
try {
  fromId = sheetIdForRead(map, fromYear, now);
} catch {
  fromId = '';
}
if (fromId && fromId === toId) fail(`${fromYear}년과 ${toYear}년 시트 ID가 같습니다 — 새해 시트를 따로 만들어 주세요`);

const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    private_key: env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  },
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });

async function meta(spreadsheetId) {
  const res = await sheets.spreadsheets.get({ spreadsheetId, fields: 'properties.title,sheets.properties.title' });
  return { title: res.data.properties?.title ?? '(제목 없음)', tabs: (res.data.sheets ?? []).map((s) => s.properties?.title) };
}

/** 탭 이름 → 값(2차원 배열). 없는 탭은 undefined */
async function readTabs(spreadsheetId, tabs, names) {
  const present = names.filter((n) => tabs.includes(n));
  if (present.length === 0) return {};
  const res = await sheets.spreadsheets.values.batchGet({ spreadsheetId, ranges: present, valueRenderOption: 'FORMATTED_VALUE' });
  return Object.fromEntries(present.map((name, i) => [name, (res.data.valueRanges?.[i]?.values ?? []).map((r) => r.map(String))]));
}

function requireHeaders(label, data, names) {
  for (const name of names) {
    if (!data[name]) fail(`${label} 시트에 '${name}' 탭이 없습니다`);
    const problems = compareHeaders(name, data[name][0] ?? []);
    if (problems.length > 0) {
      fail(`${label} 시트 '${name}' 헤더가 코드와 다릅니다 (${problems.map((p) => `${p.col}열`).join(', ')}) — node scripts/verify-sheets.mjs로 확인`);
    }
  }
}

const printList = (title, items) => {
  if (items.length === 0) return;
  console.log(`\n${title} (${items.length})`);
  for (const item of items) console.log(`  - ${item}`);
};

// ── 이월: 지난해 시트를 읽어 새해 시트를 채운다
async function prepare(apply) {
  if (!fromId) fail(`.env.local에 ${fromYear}년 시트가 없습니다`);
  const [from, to] = await Promise.all([meta(fromId), meta(toId)]);
  console.log(`${fromYear}년 시트(읽기): ${from.title}\n${toYear}년 시트(쓰기): ${to.title}\n`);

  const fromData = await readTabs(fromId, from.tabs, ['Students', 'Teachers']);
  requireHeaders(`${fromYear}년`, fromData, ['Students', 'Teachers']);
  const toData = await readTabs(toId, to.tabs, SHEET_NAMES);
  const filled = SHEET_NAMES.filter((n) => rowsToObjects(toData[n]).length > 0);
  if (filled.length > 0) fail(`${toYear}년 시트에 이미 데이터가 있습니다(${filled.join(', ')}) — 덮어쓰지 않습니다. 반 편성 뒤라면 --fill-ids·--check를 씁니다`);

  const students = promoteStudents(rowsToObjects(fromData.Students));
  const teachers = resetTeachers(rowsToObjects(fromData.Teachers));
  const absent = students.rows.filter((r) => r['장결지정일']).length;
  console.log(`학생 ${students.rows.length}명 이월 (진급·새친구 유지, 반·담임 이름·출석률 비움, ID·장결지정일 유지) — 장결자 ${absent}명`);
  console.log(`졸업(3학년) 제외 ${students.graduated}명 — 그중 장결자 ${students.graduatedAbsent}명`);
  console.log(`교사 ${teachers.length}명 이월 (Class·Role 비움) — 연임하지 않는 교사는 새 시트에서 직접 지웁니다`);
  console.log('Attendance·SermonNotes: 헤더만');
  printList('⚠️ 알 수 없는 학년(바꾸지 않고 그대로 옮김)', students.unknownGrade);
  const missingTabs = SHEET_NAMES.filter((n) => !to.tabs.includes(n));
  if (missingTabs.length > 0) console.log(`\n새로 만들 탭: ${missingTabs.join(', ')}`);

  if (!apply) {
    console.log('\n(dry-run — 아무것도 쓰지 않았습니다. 쓰려면 --apply)');
    return;
  }
  if (missingTabs.length > 0) {
    await sheets.spreadsheets.batchUpdate({
      spreadsheetId: toId,
      requestBody: { requests: missingTabs.map((title) => ({ addSheet: { properties: { title } } })) },
    });
  }
  const body = {
    Students: objectsToRows('Students', students.rows),
    Teachers: objectsToRows('Teachers', teachers),
    Attendance: [],
    SermonNotes: [],
  };
  // RAW — 장결지정일 같은 날짜 글자가 구글 시트 날짜로 바뀌면 앱이 장결로 읽지 않는다
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: toId,
    requestBody: {
      valueInputOption: 'RAW',
      data: SHEET_NAMES.map((name) => ({ range: `${name}!A1`, values: [SHEET_HEADERS[name], ...body[name]] })),
    },
  });
  console.log(`\n✅ ${toYear}년 시트에 썼습니다. 다음: 반 편성 → --fill-ids → --check`);
}

// ── 빈 ID 채우기: 새해 시트에서 ID 빈 행만
async function fill(apply, allowEmptyClass) {
  const to = await meta(toId);
  console.log(`${toYear}년 시트: ${to.title}\n`);
  const data = await readTabs(toId, to.tabs, ['Students', 'Teachers']);
  requireHeaders(`${toYear}년`, data, ['Students', 'Teachers']);
  const result = fillIds(
    { students: rowsToObjects(data.Students), teachers: rowsToObjects(data.Teachers) },
    toYear,
    { allowEmptyClass },
  );
  printList('⚠️ 같은 사람이 두 번 들어간 것 같음 — 시트에서 확인', result.duplicates.map((group) => group.join(' / ')));
  printList('건너뜀: 반이 비어 있음 (반 편성 뒤 다시 실행, 또는 --allow-empty-class로 반 자리 0)', result.skipped);
  printList('채울 ID', result.updates.map((u) => `${u.sheet} ${u.index + 2}행 ${u.who} → ${u.id}`));
  if (result.updates.length === 0) {
    console.log('\n채울 ID가 없습니다.');
    return;
  }
  if (!apply) {
    console.log('\n(dry-run — 아무것도 쓰지 않았습니다. 쓰려면 --fill-ids --apply)');
    return;
  }
  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: toId,
    requestBody: {
      valueInputOption: 'RAW',
      data: result.updates.map((u) => ({ range: `${u.sheet}!A${u.index + 2}`, values: [[u.id]] })),
    },
  });
  console.log(`\n✅ ID ${result.updates.length}개를 채웠습니다. 다음: --check`);
}

// ── 반 편성 엑셀 반영: 새해 시트의 빈 반·교사 반 배정만 채운다
async function readExcel(path) {
  const workbook = new ExcelJS.Workbook();
  try {
    await workbook.xlsx.readFile(path);
  } catch (err) {
    fail(`엑셀을 열지 못했습니다 — ${err.message}`);
  }
  if (workbook.worksheets.length !== 1) fail(`표준 형식은 시트가 하나입니다 (지금 ${workbook.worksheets.length}개)`);
  const sheet = workbook.worksheets[0];
  const values = [];
  for (let r = 1; r <= sheet.rowCount; r++) {
    const row = sheet.getRow(r);
    const cells = [];
    for (let c = 1; c <= sheet.columnCount; c++) cells.push(String(row.getCell(c).text ?? ''));
    values.push(cells);
  }
  return values;
}

const columnLetter = (sheet, name) => String.fromCharCode(65 + SHEET_HEADERS[sheet].indexOf(name));

async function importClasses(path, apply, addNew) {
  const parsed = parseClassSheet(await readExcel(path));
  if (parsed.headerError) fail(parsed.headerError);
  if (parsed.errors.length > 0) {
    printList('❌ 엑셀 값 오류 — 엑셀을 고친 뒤 다시 실행', parsed.errors);
    process.exit(1);
  }
  const to = await meta(toId);
  console.log(`${toYear}년 시트: ${to.title}\n엑셀 항목: ${parsed.entries.length}줄`);
  const data = await readTabs(toId, to.tabs, ['Students', 'Teachers']);
  requireHeaders(`${toYear}년`, data, ['Students', 'Teachers']);
  const plan = planClassImport({
    entries: parsed.entries,
    students: rowsToObjects(data.Students),
    teachers: rowsToObjects(data.Teachers),
  });

  printList('반영할 것', plan.updates.map((u) => `${u.sheet} ${u.index + 2}행 ${u.who} → ${Object.entries(u.changes).map(([k, v]) => `${k} '${v}'`).join(', ')}`));
  console.log(`\n이미 같음: ${plan.unchanged}명`);
  printList('새 행 후보 — 학생 (엑셀에만 있음, 이름 오타가 아닌지 확인)', plan.newStudents.map((r) => r.who));
  printList('새 행 후보 — 교사 (엑셀에만 있음, 이름 오타가 아닌지 확인)', plan.newTeachers.map((r) => r.who));
  printList('⚠️ 반영 안 함: 시트에 이미 다른 값 (손으로 고친 값 보호 — 시트에서 직접 확인)', plan.conflicts);
  printList('⚠️ 반영 안 함: 동명이인 (시트에서 직접 반을 채움)', plan.ambiguous);
  printList('⚠️ 반영 안 함: 세션·학년이 다른 같은 이름 (새친구 학년 배정·세션 이동인지 확인 — 같은 사람이면 시트 행의 세션·학년·반을 직접 고치고, 다른 사람이면 시트에 직접 추가)', plan.moved);
  printList('⚠️ 반영 안 함: 엑셀 안에 같은 사람이 두 줄', plan.excelDuplicates);
  printList('⚠️ 반영 안 함: 장결자', plan.absentInExcel);
  printList('반 미배정: 시트에만 있는 학생 (장결자 제외)', plan.unassignedStudents);
  printList('연임 안 함 후보: 엑셀에 없는 교사 (지우기는 시트에서 직접)', plan.teachersNotInExcel);

  const newCount = plan.newStudents.length + plan.newTeachers.length;
  if (!apply) {
    console.log(`\n(dry-run — 아무것도 쓰지 않았습니다. 쓰려면 --apply${newCount > 0 ? ', 새 행까지 넣으려면 --apply --add-new' : ''})`);
    return;
  }
  if (plan.updates.length > 0) {
    await sheets.spreadsheets.values.batchUpdate({
      spreadsheetId: toId,
      requestBody: {
        valueInputOption: 'RAW',
        data: plan.updates.flatMap((u) =>
          Object.entries(u.changes).map(([col, v]) => ({ range: `${u.sheet}!${columnLetter(u.sheet, col)}${u.index + 2}`, values: [[v]] })),
        ),
      },
    });
  }
  console.log(`\n✅ ${plan.updates.length}명 반영`);
  if (!addNew) {
    if (newCount > 0) console.log(`새 행 후보 ${newCount}명은 넣지 않았습니다 — 확인 뒤 --apply --add-new`);
    return;
  }
  for (const [sheet, rows] of [['Students', plan.newStudents], ['Teachers', plan.newTeachers]]) {
    if (rows.length === 0) continue;
    await sheets.spreadsheets.values.append({
      spreadsheetId: toId,
      range: `${sheet}!A1`,
      valueInputOption: 'RAW',
      insertDataOption: 'INSERT_ROWS',
      requestBody: { values: objectsToRows(sheet, rows) },
    });
  }
  console.log(`✅ 새 행 ${newCount}명 추가 (ID 빈칸). 다음: --fill-ids → --check`);
}

// ── 검사: 실패가 있으면 Vercel 매핑에 새해 시트를 넣지 않는다
async function check() {
  const to = await meta(toId);
  console.log(`${toYear}년 시트: ${to.title}`);
  const data = await readTabs(toId, to.tabs, SHEET_NAMES);
  let fromStudents;
  if (fromId) {
    const from = await meta(fromId);
    console.log(`${fromYear}년 시트(비교용, 읽기): ${from.title}`);
    const fromData = await readTabs(fromId, from.tabs, ['Students']);
    fromStudents = fromData.Students ? rowsToObjects(fromData.Students) : undefined;
  } else {
    console.log(`${fromYear}년 시트가 매핑에 없어 지난해 비교는 건너뜁니다`);
  }

  const result = checkSheet({
    headers: Object.fromEntries(SHEET_NAMES.map((n) => [n, data[n] ? (data[n][0] ?? []) : undefined])),
    students: data.Students ? rowsToObjects(data.Students) : [],
    teachers: data.Teachers ? rowsToObjects(data.Teachers) : [],
    toYear,
    fromStudents,
  });
  const extra = [];
  const thisYearId = map[kstYear(now)];
  if (env.GOOGLE_SPREADSHEET_ID && thisYearId && thisYearId !== env.GOOGLE_SPREADSHEET_ID) {
    extra.push(`매핑의 ${kstYear(now)}년 ID가 GOOGLE_SPREADSHEET_ID와 다릅니다 — 올해 시트를 바꾸려던 게 아니면 확인`);
  }

  console.log('\n반별 명단 (장결자 제외)');
  for (const line of result.summary) console.log(`  ${line}`);
  console.log(`장결자(반 없음, 정상): ${result.absentCount}명`);
  printList('⚠️ 경고', [...extra, ...result.warnings]);
  printList('❌ 실패', result.failures);
  console.log(result.failures.length === 0 ? '\n결론: ✅ 검사 통과' : '\n결론: ❌ 실패 — 고친 뒤 다시 --check');
  process.exitCode = result.failures.length === 0 ? 0 : 1;
}

const run = values.importClasses !== undefined
  ? importClasses(values.importClasses, flags.has('apply'), flags.has('add-new'))
  : flags.has('check')
  ? check()
  : flags.has('fill-ids')
    ? fill(flags.has('apply'), flags.has('allow-empty-class'))
    : prepare(flags.has('apply'));

run.catch((err) => {
  console.error('실패:', err.message);
  process.exitCode = 1;
});
