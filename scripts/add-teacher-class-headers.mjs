// Teachers 시트 J·K열에 반 배정 헤더(Class·Role)를 추가 (멱등 — 이미 있으면 스킵)
// ⚠️ 실시트를 고친다. 반별 담임·부담임 표시 기능을 배포하기 전에 사람이 한 번 실행한다.
// 교사 저장(teacherToRow)은 헤더 이름이 아니라 A열부터 순서대로 쓰므로, A~I가 예상 순서가 아니면
// 아무것도 고치지 않고 종료 코드 1로 멈춘다.
// 실행: node scripts/add-teacher-class-headers.mjs

import { readFileSync } from 'node:fs';
import { google } from 'googleapis';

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

const env = loadEnvLocal();
const SPREADSHEET_ID = env.GOOGLE_SPREADSHEET_ID;

const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    private_key: env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  },
  scopes: ['https://www.googleapis.com/auth/spreadsheets'],
});
const sheets = google.sheets({ version: 'v4', auth });

// teacherToRow(src/app/api/teachers/route.ts)가 쓰는 순서와 같아야 한다
const EXPECTED = ['ID', 'Session', 'Team', 'Name', 'Phone', 'Address', 'Birthdate', 'Notes', 'Lunar'];
const NEW_HEADERS = ['Class', 'Role'];

async function ensureClassHeaders() {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: SPREADSHEET_ID,
    range: 'Teachers!1:1',
    valueRenderOption: 'FORMATTED_VALUE',
  });
  const header = (res.data.values?.[0] ?? []).map((v) => String(v).trim());

  const base = header.slice(0, EXPECTED.length);
  const rest = header.slice(EXPECTED.length);
  const baseOk = EXPECTED.every((name, i) => base[i] === name);
  // J·K에 이미 일부만 있으면(예: Class만) 이어서 채운다. 그 밖의 값이 있으면 멈춘다
  const restOk = rest.length <= NEW_HEADERS.length && rest.every((name, i) => name === NEW_HEADERS[i]);

  if (!baseOk || !restOk) {
    console.error('Teachers 헤더가 예상과 달라 아무것도 고치지 않았습니다.');
    console.error(`  예상: ${[...EXPECTED, ...NEW_HEADERS].join(', ')}`);
    console.error(`  현재: ${header.join(', ')}`);
    process.exit(1);
  }
  if (rest.length === NEW_HEADERS.length) {
    console.log('Class·Role 헤더: 이미 존재 (J·K열)');
    return;
  }

  await sheets.spreadsheets.values.update({
    spreadsheetId: SPREADSHEET_ID,
    range: 'Teachers!J1:K1',
    valueInputOption: 'RAW',
    requestBody: { values: [NEW_HEADERS] },
  });
  console.log('Class·Role 헤더: J1·K1에 추가 완료');
}

ensureClassHeaders().catch((err) => {
  console.error(err);
  process.exit(1);
});
