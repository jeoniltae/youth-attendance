// ⚠️ 운영 시트를 고치는 스크립트 — Students 시트의 비고(Notes) 칸만 쓴다.
// 사용 절차는 .claude/skills/student-notes/SKILL.md. 사용자 요청 없이 실행하지 않는다.
//
// 1) 미리보기 (시트 읽기만, 쓰기 없음)
//      node scripts/update-student-notes.mjs <저장소 밖 입력.json>
//    → 학생별 바뀌기 전/후를 출력하고 <입력>.plan.json을 만든다
// 2) 적용 (사람이 미리보기를 확인한 뒤에만)
//      node scripts/update-student-notes.mjs <같은 입력.json> --apply
//    → plan.json의 행마다 ID와 현재 비고가 미리보기 때와 같은지 다시 확인하고, 하나라도 다르면
//      아무것도 쓰지 않고 멈춘다. 같으면 Notes 칸만 쓰고 다시 읽어 확인한다
//
// 입력.json (실제 학생 정보가 들어가므로 저장소 안 경로는 거절한다):
//   [{ "name": "홍길동", "grade": "1", "class": "3", "session": "오전",
//      "append": "추가할 내용", "replace": [{ "from": "기존 문구", "to": "새 문구" }] }]
//   name만 필수. grade·class·session은 동명이인을 거를 때 쓴다. append·replace 중 하나 이상 필요.
//
// 시트: 한국 시간 올해 시트(GOOGLE_SPREADSHEET_IDS). 지난해 시트를 고치려면 --year 2026 (미리보기·적용 모두 같은 값으로)

import { readFileSync, writeFileSync, existsSync, rmSync } from 'node:fs';
import { resolve, relative, isAbsolute, sep } from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { google } from 'googleapis';
import { findStudent, applyNoteEdit, describe, columnLetter } from './student-notes-lib.mjs';
import { sheetForScript, withoutYearArg } from '../src/lib/sheet-year.ts';

const SHEET = 'Students';
const REPO_ROOT = resolve(fileURLToPath(new URL('..', import.meta.url)));

function fail(msg) {
  console.error(`중단: ${msg}`);
  process.exit(1);
}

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

// ── 인자 ──
const args = withoutYearArg(process.argv.slice(2));
const apply = args.includes('--apply');
const inputArg = args.find((a) => !a.startsWith('--'));
if (!inputArg) fail('입력 파일 경로가 필요합니다. 사용법은 파일 머리말 참고');

const inputPath = resolve(inputArg);
const rel = relative(REPO_ROOT, inputPath);
// '..notes.json'처럼 점 두 개로 시작하는 저장소 안 파일을 밖으로 착각하지 않게 경로 구분자까지 본다
const outsideRepo = isAbsolute(rel) || rel === '..' || rel.startsWith(`..${sep}`);
if (!outsideRepo) {
  fail('입력 파일이 저장소 안에 있습니다. 실제 학생 정보가 커밋되지 않게 저장소 밖 임시 폴더에 두세요');
}
if (!existsSync(inputPath)) fail(`입력 파일이 없습니다: ${inputPath}`);
const planPath = `${inputPath}.plan.json`;
// plan이 어느 입력에서 나왔는지 — 입력을 고친 뒤 미리보기 없이 --apply 하면 거절한다
const inputHash = () => createHash('sha256').update(readFileSync(inputPath)).digest('hex');

// ── 시트 ──
const env = loadEnvLocal();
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
const SPREADSHEET_ID = sheet.spreadsheetId;
const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    private_key: env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  },
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });

// 헤더 이름으로 객체화. rowNumber는 시트의 절대 행 번호(헤더=1)
async function readStudents() {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: SHEET,
    valueRenderOption: 'FORMATTED_VALUE',
  });
  const [header = [], ...body] = res.data.values ?? [];
  const headers = header.map(String);
  const notesIndex = headers.indexOf('Notes');
  if (headers.indexOf('ID') === -1 || notesIndex === -1) {
    fail(`${SHEET} 시트 헤더에 ID 또는 Notes가 없습니다 — 시트 구조가 바뀌었는지 확인하세요`);
  }
  const rows = body.map((cells, i) => {
    const row = { rowNumber: i + 2 };
    headers.forEach((h, j) => (row[h] = cells[j] == null ? '' : String(cells[j])));
    return row;
  });
  return { rows, notesColumn: columnLetter(notesIndex) };
}

function printChange(label, before, after) {
  console.log(`\n■ ${label}`);
  console.log('  [전]');
  console.log((before || '(비어 있음)').replace(/^/gm, '    '));
  console.log('  [후]');
  console.log(after.replace(/^/gm, '    '));
}

async function preview() {
  // 예전 plan을 먼저 지운다 — 이번 미리보기가 실패했는데 --apply가 예전 plan을 쓰는 일을 막는다
  rmSync(planPath, { force: true });
  let items;
  try {
    items = JSON.parse(readFileSync(inputPath, 'utf8'));
  } catch (e) {
    fail(`입력 JSON을 읽지 못했습니다: ${e.message}`);
  }
  if (!Array.isArray(items) || items.length === 0) fail('입력은 비어 있지 않은 배열이어야 합니다');

  // 항목 형태는 시트를 읽기 전에 본다 — 잘못된 입력 때문에 운영 시트를 읽지 않게
  const shapeErrors = items.flatMap((item, i) =>
    !item || typeof item !== 'object' || Array.isArray(item) || typeof item.name !== 'string'
      ? [`${i + 1}번째 항목: { "name": "이름", ... } 형태의 객체가 아님`]
      : item.replace != null && !Array.isArray(item.replace)
        ? [`${i + 1}번째 항목(${item.name}): replace는 배열이어야 함`]
        : [],
  );
  if (shapeErrors.length) {
    fail('입력 형식이 잘못됐습니다 (시트는 읽지 않음):\n' + shapeErrors.map((e) => `  - ${e}`).join('\n'));
  }

  const { rows } = await readStudents();
  const errors = [];
  const plan = [];
  const seen = new Set();

  items.forEach((item, i) => {
    const who = `${i + 1}번째 항목(${item.grade ?? '?'}학년 ${item.class ?? '?'}반 ${item.name ?? ''})`;
    const found = findStudent(rows, item);
    if (!found.ok) {
      errors.push(`${who}: ${found.reason}` + (found.candidates.length ? `\n    후보: ${found.candidates.join('\n          ')}` : ''));
      return;
    }
    const row = found.row;
    if (seen.has(row.ID)) {
      errors.push(`${who}: 같은 학생이 입력에 두 번 있습니다 — 한 항목으로 합치세요`);
      return;
    }
    seen.add(row.ID);
    try {
      const after = applyNoteEdit(row.Notes, item);
      plan.push({ rowNumber: row.rowNumber, id: row.ID, label: describe(row), before: row.Notes, after });
    } catch (e) {
      errors.push(`${who}: ${e.message}`);
    }
  });

  if (errors.length) {
    console.error('아래 문제 때문에 미리보기를 만들지 않았습니다 (시트는 그대로):');
    for (const e of errors) console.error(`  - ${e}`);
    process.exit(1);
  }

  for (const p of plan) printChange(p.label, p.before, p.after);
  writeFileSync(planPath, JSON.stringify({ createdAt: new Date().toISOString(), inputHash: inputHash(), year: sheet.year, items: plan }, null, 2));
  console.log(`\n미리보기 ${plan.length}명. 시트에는 아직 쓰지 않았습니다.`);
  console.log(`확인 후 적용: node scripts/update-student-notes.mjs "${inputArg}" --apply`);
}

async function applyPlan() {
  if (!existsSync(planPath)) fail('미리보기 결과(plan.json)가 없습니다. 먼저 --apply 없이 실행하세요');
  const { items, inputHash: planHash, year: planYear } = JSON.parse(readFileSync(planPath, 'utf8'));
  if (planHash !== inputHash()) fail('미리보기 뒤에 입력 파일이 바뀌었습니다. 아무것도 쓰지 않았습니다. 미리보기부터 다시 하세요');
  // 이월 학생은 해가 바뀌어도 ID·비고가 같아 아래 확인을 통과할 수 있다 — 미리보기와 다른 해 시트에는 쓰지 않는다
  if (planYear !== sheet.year) fail(`미리보기는 ${planYear ?? '(연도 없음)'}년 시트, 지금은 ${sheet.year}년 시트입니다. 아무것도 쓰지 않았습니다. 같은 --year로 미리보기부터 다시 하세요`);

  // 쓰기 직전에 다시 읽어, 미리보기 뒤에 행이 밀렸거나(학생 삭제) 비고가 바뀌었으면 전부 멈춘다
  const { rows, notesColumn } = await readStudents();
  const byRow = new Map(rows.map((r) => [r.rowNumber, r]));
  const stale = items.filter((p) => {
    const r = byRow.get(p.rowNumber);
    return !r || r.ID !== p.id || r.Notes !== p.before;
  });
  if (stale.length) {
    fail(
      '미리보기 뒤에 시트가 바뀌었습니다. 아무것도 쓰지 않았습니다. 미리보기부터 다시 하세요:\n' +
        stale.map((p) => `  - ${p.label}`).join('\n'),
    );
  }

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: SPREADSHEET_ID,
    requestBody: {
      valueInputOption: 'RAW',
      data: items.map((p) => ({
        range: `${SHEET}!${notesColumn}${p.rowNumber}`,
        values: [[p.after]],
      })),
    },
  });

  const { rows: after } = await readStudents();
  const afterByRow = new Map(after.map((r) => [r.rowNumber, r]));
  const wrong = items.filter((p) => afterByRow.get(p.rowNumber)?.Notes !== p.after);
  if (wrong.length) {
    fail('쓰기 뒤 다시 읽은 값이 예상과 다릅니다. 시트를 직접 확인하세요:\n' + wrong.map((p) => `  - ${p.label}`).join('\n'));
  }
  console.log(`적용 완료: ${items.length}명의 비고를 고치고 다시 읽어 확인했습니다.`);
  for (const p of items) console.log(`  - ${p.label}`);
}

(apply ? applyPlan() : preview()).catch((err) => {
  console.error(err);
  process.exit(1);
});
