// Google Sheets API v4 클라이언트 — Service Account 인증
//
// 연도별 시트(src/lib/sheet-year.ts): 쓰기 함수는 연도를 받지 않고 언제나 쓰기 시트(한국 시간 올해)에만 쓴다 —
// 지난해 시트에 쓰는 코드는 만들 수 없다. 읽기 함수만 선택 인자 { year }로 다른 해 시트를 읽는다.

import { google } from 'googleapis';
import {
  fallbackWarning,
  hasSheetForYear,
  parseSheetMap,
  readSheetId,
  sheetIdForWrite,
  type ParsedSheetMap,
} from '@/lib/sheet-year';

function getAuth() {
  return new google.auth.GoogleAuth({
    credentials: {
      client_email: process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL,
      private_key: process.env.GOOGLE_PRIVATE_KEY?.replace(/\\n/g, '\n'),
    },
    scopes: ['https://www.googleapis.com/auth/spreadsheets'],
  });
}

export function getSheetsClient() {
  const auth = getAuth();
  return google.sheets({ version: 'v4', auth });
}

// 같은 안내를 요청마다 되풀이하지 않도록 프로세스당 한 번씩만 남긴다
const logged = new Set<string>();
function logOnce(message: string, level: 'error' | 'warn') {
  if (logged.has(message)) return;
  logged.add(message);
  console[level](`[sheets] ${message}`);
}

// 매핑은 요청마다 환경변수에서 읽는다 — 1/1 자정을 넘긴 서버도 다음 요청부터 새 시트를 고른다
function sheetMap(now: Date): ParsedSheetMap {
  const parsed = parseSheetMap(process.env.GOOGLE_SPREADSHEET_IDS, process.env.GOOGLE_SPREADSHEET_ID, now);
  if (parsed.error) logOnce(`${parsed.error} — GOOGLE_SPREADSHEET_ID로 계속합니다`, 'error');
  return parsed;
}

function writeSpreadsheetId(): string {
  const now = new Date();
  const { map } = sheetMap(now);
  const warning = fallbackWarning(map, now);
  if (warning) logOnce(warning, 'warn');
  return sheetIdForWrite(map, now);
}

export interface ReadOptions {
  /** 읽을 연도. 생략하거나 올해면 쓰기 시트와 같은 곳. 매핑이 없으면 연도와 상관없이 한 시트 */
  year?: number;
}

function readSpreadsheetId(options?: ReadOptions): string {
  const now = new Date();
  return options?.year === undefined ? writeSpreadsheetId() : readSheetId(sheetMap(now), options.year, now);
}

/** 그 연도의 시트가 설정돼 있는지 — 매핑이 없으면 올해만 (`?year=` 미리보기 404 판단) */
export function sheetYearAvailable(year: number): boolean {
  const now = new Date();
  return hasSheetForYear(sheetMap(now), year, now);
}

export const SHEET = {
  STUDENTS: 'Students',
  TEACHERS: 'Teachers',
  ATTENDANCE: 'Attendance',
  SERMON_NOTES: 'SermonNotes',
} as const;

// 시트 이름 → sheetId(숫자) 매핑 (deleteRow의 batchUpdate에 필요)
async function getSheetTitleToIdMap(spreadsheetId: string): Promise<Record<string, number>> {
  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.get({
    spreadsheetId,
    fields: 'sheets.properties',
  });

  const map: Record<string, number> = {};
  for (const sheet of res.data.sheets ?? []) {
    const title = sheet.properties?.title;
    const sheetId = sheet.properties?.sheetId;
    if (typeof title === 'string' && typeof sheetId === 'number') {
      map[title] = sheetId;
    }
  }
  return map;
}

function rowsToObjects(rows: unknown[][]): Record<string, string>[] {
  if (rows.length === 0) return [];

  const [header, ...dataRows] = rows;
  return dataRows.map((row) =>
    header.reduce<Record<string, string>>((acc, key, i) => {
      acc[String(key)] = String(row[i] ?? '');
      return acc;
    }, {}),
  );
}

// 헤더 행(1행)만 읽기 — 위치 기반으로 쓰기 전에 칸 이름을 확인할 때 쓴다
export async function readHeaderRow(sheetName: string, options?: ReadOptions): Promise<string[]> {
  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: readSpreadsheetId(options),
    range: `${sheetName}!1:1`,
    valueRenderOption: 'FORMATTED_VALUE',
  });
  return (res.data.values?.[0] ?? []).map((v) => String(v).trim());
}

// 헤더 행(1행)을 키로 사용해 시트 데이터를 객체 배열로 읽기
export async function readSheet(sheetName: string, options?: ReadOptions): Promise<Record<string, string>[]> {
  return readSheetFrom(readSpreadsheetId(options), sheetName);
}

async function readSheetFrom(spreadsheetId: string, sheetName: string): Promise<Record<string, string>[]> {
  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId,
    range: sheetName,
    valueRenderOption: 'FORMATTED_VALUE',
  });

  return rowsToObjects((res.data.values ?? []) as unknown[][]);
}

// 여러 탭을 요청 1번으로 읽기 — polling 화면이 분당 읽기 한도를 덜 쓰게 한다. 결과 순서는 sheetNames와 같다
export async function readSheets(
  sheetNames: string[],
  options?: ReadOptions,
): Promise<Record<string, string>[][]> {
  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.batchGet({
    spreadsheetId: readSpreadsheetId(options),
    ranges: sheetNames,
    valueRenderOption: 'FORMATTED_VALUE',
  });

  return (res.data.valueRanges ?? []).map((range) =>
    rowsToObjects((range.values ?? []) as unknown[][]),
  );
}

// 행 추가 (RAW — 날짜처럼 보이는 문자열도 그대로 텍스트로 저장, 자동 변환 방지)
export async function appendRow(sheetName: string, row: string[]): Promise<void> {
  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.append({
    spreadsheetId: writeSpreadsheetId(),
    range: sheetName,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] },
  });
}

// 조건에 맞는 첫 행을 찾아 절대 행 번호(1-based, 헤더 포함) 반환. 없으면 null
// 쓰기(updateRow·deleteRow) 전에 쓰므로 연도 인자 없이 언제나 쓰기 시트에서 찾는다
export async function findRowNumber(
  sheetName: string,
  predicate: (row: Record<string, string>) => boolean,
): Promise<number | null> {
  const rows = await readSheet(sheetName);
  const index = rows.findIndex(predicate);
  return index === -1 ? null : index + 2;
}

// 특정 행 전체를 새 값으로 교체 (rowNumber는 1-based, 헤더 포함 절대 행 번호)
export async function updateRow(sheetName: string, rowNumber: number, values: string[]): Promise<void> {
  const sheets = getSheetsClient();
  await sheets.spreadsheets.values.update({
    spreadsheetId: writeSpreadsheetId(),
    range: `${sheetName}!A${rowNumber}`,
    valueInputOption: 'RAW',
    requestBody: { values: [values] },
  });
}

// 한 행에서 머리글로 고른 칸만 요청 1번으로 쓴다 — 나머지 칸은 건드리지 않는다 (header는 readHeaderRow 결과)
export async function updateCells(
  sheetName: string,
  rowNumber: number,
  header: string[],
  values: Record<string, string>,
): Promise<void> {
  await updateRowsCells(sheetName, header, [{ rowNumber, values }]);
}

// 여러 행의 고른 칸을 요청 1번으로 쓴다 — 전부 쓰이거나 하나도 쓰이지 않는다
// ponytail: 열 이름을 한 글자로 만들어 Z열까지만 된다(넘으면 API 오류). 26열을 넘기면 두 글자 열을 지원할 것
export async function updateRowsCells(
  sheetName: string,
  header: string[],
  rows: { rowNumber: number; values: Record<string, string> }[],
): Promise<void> {
  const data = rows.flatMap(({ rowNumber, values }) =>
    Object.entries(values).map(([name, value]) => {
      const column = header.indexOf(name);
      if (column === -1) throw new Error(`머리글을 찾을 수 없습니다: ${sheetName} ${name}`);
      return {
        range: `${sheetName}!${String.fromCharCode(65 + column)}${rowNumber}`,
        values: [[value]],
      };
    }),
  );
  await getSheetsClient().spreadsheets.values.batchUpdate({
    spreadsheetId: writeSpreadsheetId(),
    requestBody: { valueInputOption: 'RAW', data },
  });
}

// 조건에 맞는 행을 지우는 대신 첫 칸만 표시를 남기고 비운다 — 행 번호가 밀리지 않아, 서로 다른 반이
// 동시에 해제해도 남의 행을 건드리지 않는다. 줄을 완전히 비우지 않는 건 append가 표의 끝을 찾기 때문이다.
// rows는 readSheet·readSheets로 읽은 전체 행(번호 계산 기준). 추가는 끝에만 일어나므로 조금 전 값이어도 안전하다
export const RETIRED_ROW_MARK = '해제';

export async function retireRowsWhere(
  sheetName: string,
  rows: Record<string, string>[],
  predicate: (row: Record<string, string>) => boolean,
): Promise<void> {
  const data = rows.flatMap((row, i) =>
    predicate(row)
      ? [{
          range: `${sheetName}!A${i + 2}`, // +2: 헤더(1) + 0-based → 1-based
          values: [[RETIRED_ROW_MARK, ...Object.keys(row).slice(1).map(() => '')]],
        }]
      : [],
  );
  if (data.length === 0) return;

  await getSheetsClient().spreadsheets.values.batchUpdate({
    spreadsheetId: writeSpreadsheetId(),
    requestBody: { valueInputOption: 'RAW', data },
  });
}

// 조건에 맞는 모든 행을 삭제하고 삭제된 행 수를 반환.
// 절대 행 번호를 내림차순으로 batchUpdate에 넣어(뒤 행부터 삭제) 인덱스 밀림을 방지한다.
export async function deleteRowsWhere(
  sheetName: string,
  predicate: (row: Record<string, string>) => boolean,
): Promise<number> {
  const spreadsheetId = writeSpreadsheetId(); // 읽은 시트와 지우는 시트가 자정 경계에서 갈리지 않게 한 번만 정한다
  const rows = await readSheetFrom(spreadsheetId, sheetName);
  const rowNumbers = rows
    .map((row, i) => ({ row, num: i + 2 })) // +2: 헤더(1) + 0-based → 1-based
    .filter(({ row }) => predicate(row))
    .map(({ num }) => num)
    .sort((a, b) => b - a);

  if (rowNumbers.length === 0) return 0;

  const sheets = getSheetsClient();
  const sheetIdMap = await getSheetTitleToIdMap(spreadsheetId);
  const sheetId = sheetIdMap[sheetName];
  if (sheetId === undefined) {
    throw new Error(`시트를 찾을 수 없습니다: ${sheetName}`);
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: rowNumbers.map((num) => ({
        deleteDimension: {
          range: {
            sheetId,
            dimension: 'ROWS',
            startIndex: num - 1,
            endIndex: num,
          },
        },
      })),
    },
  });
  return rowNumbers.length;
}

// 특정 행 삭제 (rowNumber는 1-based, 헤더 포함 절대 행 번호)
export async function deleteRow(sheetName: string, rowNumber: number): Promise<void> {
  const spreadsheetId = writeSpreadsheetId();
  const sheets = getSheetsClient();
  const sheetIdMap = await getSheetTitleToIdMap(spreadsheetId);
  const sheetId = sheetIdMap[sheetName];
  if (sheetId === undefined) {
    throw new Error(`시트를 찾을 수 없습니다: ${sheetName}`);
  }

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId,
    requestBody: {
      requests: [
        {
          deleteDimension: {
            range: {
              sheetId,
              dimension: 'ROWS',
              startIndex: rowNumber - 1,
              endIndex: rowNumber,
            },
          },
        },
      ],
    },
  });
}
