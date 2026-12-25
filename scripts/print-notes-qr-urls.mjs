// 반별 말씀노트 QR 주소 목록을 출력한다. 출력에 실제 토큰이 있으므로 저장소에 남기지 않는다
// 실행: node scripts/print-notes-qr-urls.mjs https://배포주소 [--year 2027]   (기본은 한국 시간 올해 시트 — 12월에 새해 QR을 미리 뽑을 때 --year)

import { google } from 'googleapis';
import { makeClassToken } from '../src/lib/notes-token.ts';
import { sheetForScript, withoutYearArg } from '../src/lib/sheet-year.ts';

process.loadEnvFile(new URL('../.env.local', import.meta.url));

const baseUrl = (withoutYearArg(process.argv.slice(2))[0] ?? 'http://localhost:3000').replace(/\/$/, '');
// 연도별 시트 — GOOGLE_SPREADSHEET_IDS 매핑에서 한국 시간 올해, --year 2026이면 그 해. 매핑이 없으면 GOOGLE_SPREADSHEET_ID
// (src/lib/sheet-year.ts — 앱이 쓰는 시트와 같은 규칙)
const sheet = sheetForScript(process.env, process.argv.slice(2), new Date());
for (const warning of sheet.warnings) console.warn(`⚠️ ${warning}`);
console.log(`[${sheet.year}년 시트]`);

const auth = new google.auth.GoogleAuth({
  credentials: {
    client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
    private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
  },
  scopes: ['https://www.googleapis.com/auth/spreadsheets.readonly'],
});
const sheets = google.sheets({ version: 'v4', auth });

async function main() {
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: sheet.spreadsheetId,
    range: 'Students',
  });
  const [header, ...rows] = res.data.values ?? [];
  const col = (name) => header.indexOf(name);

  const classes = new Map();
  for (const row of rows) {
    const session = row[col('Session')] ?? '';
    const grade = row[col('Grade')] ?? '';
    const klass = row[col('Class')] ?? '';
    if (!session || !klass || grade === '새친구') continue;
    classes.set(`${session} ${grade}학년 ${klass}반`, makeClassToken(session, grade, klass));
  }

  for (const [label, token] of [...classes].sort(([a], [b]) => a.localeCompare(b, 'ko'))) {
    console.log(`${label}\t${baseUrl}/notes/c/${token}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
