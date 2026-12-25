// ⚠️ 운영 시트를 읽는 스크립트 — Students·Attendance 탭을 읽기만 하고 시트에는 쓰지 않는다.
// 교적부(/registry)와 같은 컬럼의 xlsx를 바탕화면에 만든다. 사용 절차는 .claude/skills/registry-export/SKILL.md.
// 사용자 요청 없이 실행하지 않는다.
//
// 실행:
//   node scripts/export-registry.mjs                          오전·오후 전체, 한 파일에 시트 두 개
//   node scripts/export-registry.mjs --session 오후            오후만
//   node scripts/export-registry.mjs --grade 2 --split         2학년만, 오전·오후 파일 따로
//   node scripts/export-registry.mjs --session 오후 --grade 1,2
//   node scripts/export-registry.mjs --year 2026               지난해 시트 (기본은 한국 시간 올해 시트)
//   node scripts/export-registry.mjs --split --by-grade         오전·오후 파일 따로, 각 파일 시트는 학년별
//
// 출력은 세션별 인원과 파일 이름뿐이다. 학생 정보는 화면에 찍지 않는다.
// 같은 이름 파일이 하나라도 있으면 아무 파일도 쓰지 않고 멈춘다.

import { constants, copyFileSync, existsSync, readFileSync, rmSync } from 'node:fs';
import { homedir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import ExcelJS from 'exceljs';
import { google } from 'googleapis';
import { sheetForScript, withoutYearArg } from '../src/lib/sheet-year.ts';
import {
  ATTENDANCE_HEADERS, STUDENT_HEADERS, addSheet, buildExport, isOutsideRepo, parseArgs, planPaths,
} from './export-registry-lib.mjs';

const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));
const DESKTOP = join(homedir(), 'Desktop');

function fail(msg) {
  console.error(`중단: ${msg}`);
  process.exit(1);
}

function loadEnvLocal() {
  let text;
  try {
    text = readFileSync(new URL('../.env.local', import.meta.url), 'utf8');
  } catch {
    fail('.env.local을 읽지 못했습니다');
  }
  const env = {};
  for (const line of text.split('\n')) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eq = trimmed.indexOf('=');
    if (eq === -1) continue;
    let value = trimmed.slice(eq + 1).trim();
    if ((value.startsWith('"') && value.endsWith('"')) || (value.startsWith("'") && value.endsWith("'"))) {
      value = value.slice(1, -1);
    }
    env[trimmed.slice(0, eq).trim()] = value;
  }
  return env;
}

// ── 인자·저장 위치 (시트를 읽기 전에 본다) ──
const opts = parseArgs(withoutYearArg(process.argv.slice(2)));
if (opts.error) fail(opts.error);
if (!existsSync(DESKTOP)) fail('바탕화면 폴더를 찾지 못했습니다');
if (!isOutsideRepo(DESKTOP, REPO_ROOT)) fail('저장 위치가 저장소 안입니다');

// ── 시트 읽기 (batchGet 1회) ──
const env = loadEnvLocal();
for (const key of ['GOOGLE_SERVICE_ACCOUNT_EMAIL', 'GOOGLE_PRIVATE_KEY']) {
  if (!env[key]) fail(`.env.local에 ${key}가 없습니다`);
}
// 연도별 시트 — GOOGLE_SPREADSHEET_IDS 매핑에서 한국 시간 올해, --year 2026이면 그 해. 매핑이 없으면 GOOGLE_SPREADSHEET_ID
// (src/lib/sheet-year.ts — 앱이 쓰는 시트와 같은 규칙)
let sheet;
try {
  sheet = sheetForScript(env, process.argv.slice(2), new Date());
} catch (err) {
  fail(err.message);
}
for (const warning of sheet.warnings) console.warn(`⚠️ ${warning}`);
console.log(`[${sheet.year}년 시트]`);
const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    private_key: env.GOOGLE_PRIVATE_KEY.replace(/\\n/g, '\n'),
  },
  scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
});
const sheets = google.sheets({ version: 'v4', auth });

// 1행을 머리글로 객체화 (src/lib/sheets.ts의 rowsToObjects와 같은 방식)
function toObjects(values, sheetName, required) {
  const [header = [], ...body] = values ?? [];
  const headers = header.map(String);
  const missing = required.filter((h) => !headers.includes(h));
  if (missing.length) fail(`${sheetName} 시트 머리글에 ${missing.join('·')}가 없습니다 — 시트 구조가 바뀌었는지 확인하세요`);
  return body.map((cells) => Object.fromEntries(headers.map((h, i) => [h, String(cells[i] ?? '')])));
}

let students;
let attendance;
try {
  const res = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: sheet.spreadsheetId,
    ranges: ['Students', 'Attendance'],
    valueRenderOption: 'FORMATTED_VALUE',
  });
  const [s, a] = res.data.valueRanges ?? [];
  students = toObjects(s?.values, 'Students', STUDENT_HEADERS);
  attendance = toObjects(a?.values, 'Attendance', ATTENDANCE_HEADERS);
} catch (e) {
  fail(`시트를 읽지 못했습니다: ${e.message}`);
}

// ── 쓸 파일 정하기 ──
const today = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10); // 한국 시간 오늘
const result = buildExport({ students, attendance, today, ...opts });
if (result.error) fail(result.error);
const planned = planPaths(DESKTOP, result.files, existsSync);
if (planned.error) fail(`${planned.error} — 옮기거나 지운 뒤 다시 실행하세요`);

// ── 엑셀 ── 임시 이름으로 쓴 뒤 '같은 이름이 있으면 실패하는' 복사로 제자리에 놓는다.
// 위 검사와 이 사이(시트 읽기·파일 쓰기 동안)에 같은 이름 파일이 생겨도 덮어쓰지 않는다.
// 하나라도 실패하면 이번 실행에서 만든 파일만 지운다(원래 있던 파일은 written에 들어가지 않는다)
const written = [];
const tmps = [];
try {
  for (const [i, file] of result.files.entries()) {
    const workbook = new ExcelJS.Workbook();
    for (const sheet of file.sheets) addSheet(workbook, sheet);
    const path = planned.paths[i];
    const tmp = `${path}.tmp`;
    tmps.push(tmp);
    await workbook.xlsx.writeFile(tmp);
    copyFileSync(tmp, path, constants.COPYFILE_EXCL);
    written.push(path);
  }
} catch (e) {
  for (const p of written) rmSync(p, { force: true });
  for (const p of tmps) rmSync(p, { force: true });
  if (e.code === 'EEXIST') fail(`바탕화면에 같은 이름의 파일이 생겼습니다 — 아무 파일도 남기지 않았습니다. 옮기거나 지운 뒤 다시 실행하세요`);
  fail(`파일을 쓰지 못했습니다: ${e.message}`);
}
for (const p of tmps) rmSync(p, { force: true });

const countText = result.counts.map((c) => `${c.session} ${c.count}명`).join(' · ');
console.log(`${countText} → 바탕화면 ${result.files.map((f) => f.fileName).join(', ')}`);
