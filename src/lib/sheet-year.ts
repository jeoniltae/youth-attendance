// 연도별 스프레드시트 고르기 — 학년이 1/1에 올라가 출석부는 해마다 새 시트를 쓴다(docs/yearly-sheet-operation.md)
//
// 순수 함수만 둔다. Node 스크립트가 이 파일을 바로 불러오므로(scripts/verify-sheet-year.mjs 등) 다른 파일을
// import하지 않고, TS 전용 문법(enum·생성자 매개변수 속성)도 쓰지 않는다. "지금"은 인자로 받아 날짜를 바꿔 검사한다.
//
// 규칙
// - GOOGLE_SPREADSHEET_IDS(JSON, {"2026":"<id>","2027":"<id>"})가 없으면 GOOGLE_SPREADSHEET_ID를 올해 시트로 쓴다
// - JSON이 깨졌으면 오류를 알리고 GOOGLE_SPREADSHEET_ID로 계속한다 — 환경변수 오타가 주일 출석 중단이 되지 않게
// - 쓰기 시트는 한국 시간 올해. 매핑에 올해가 없으면 올해보다 앞선 가장 최근 연도로 계속한다(경고)
// - 올해가 아닌 연도는 읽기만 한다. 매핑에 없는 연도를 읽으려 하면 SheetYearNotFoundError
// - 매핑이 없거나 깨졌으면 어느 연도를 읽든 GOOGLE_SPREADSHEET_ID 한 시트 — 지금 동작 그대로(1/1~1/2 메인의 12/27 조회 등)

export type SheetMap = Record<number, string>;

export class SheetYearNotFoundError extends Error {
  year: number;
  constructor(year: number) {
    super(`${year}년 시트가 설정되어 있지 않습니다`);
    this.name = 'SheetYearNotFoundError';
    this.year = year;
  }
}

const KST_OFFSET_MS = 9 * 60 * 60 * 1000;

// 한국 시간 기준 연도 — 서버(Vercel)는 UTC라 getFullYear()를 쓰면 1/1 00~09시에 지난해가 나온다
export function kstYear(now: Date): number {
  return new Date(now.getTime() + KST_OFFSET_MS).getUTCFullYear();
}

export interface ParsedSheetMap {
  map: SheetMap;
  /** GOOGLE_SPREADSHEET_ID로 대신한 이유(깨진 JSON, 올해·지난해 시트 없음). 정상이면 null */
  error: string | null;
  /** GOOGLE_SPREADSHEET_IDS가 올바르게 설정되어 연도별로 시트를 고르는지 — false면 한 시트로 운영 */
  configured: boolean;
}

function fallbackMap(fallbackId: string | undefined, now: Date): SheetMap {
  return fallbackId ? { [kstYear(now)]: fallbackId } : {};
}

export function parseSheetMap(
  json: string | undefined,
  fallbackId: string | undefined,
  now: Date,
): ParsedSheetMap {
  if (!json || !json.trim()) return { map: fallbackMap(fallbackId, now), error: null, configured: false };

  let parsed: unknown;
  try {
    parsed = JSON.parse(json);
  } catch {
    return { map: fallbackMap(fallbackId, now), error: 'GOOGLE_SPREADSHEET_IDS가 올바른 JSON이 아닙니다', configured: false };
  }
  if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
    return { map: fallbackMap(fallbackId, now), error: 'GOOGLE_SPREADSHEET_IDS는 {"연도":"시트 ID"} 형태여야 합니다', configured: false };
  }

  const map: SheetMap = {};
  for (const [key, value] of Object.entries(parsed)) {
    if (!/^\d{4}$/.test(key) || typeof value !== 'string' || !value.trim()) {
      return {
        map: fallbackMap(fallbackId, now),
        error: `GOOGLE_SPREADSHEET_IDS의 "${key}" 항목이 올바르지 않습니다(연도 4자리 → 시트 ID 문자열)`,
        configured: false,
      };
    }
    map[Number(key)] = value.trim();
  }
  if (Object.keys(map).length === 0) {
    return { map: fallbackMap(fallbackId, now), error: 'GOOGLE_SPREADSHEET_IDS가 비어 있습니다', configured: false };
  }
  // 올해·지난해 시트가 하나도 없으면(예: 12월에 내년 시트만 넣음) 올해 자리를 GOOGLE_SPREADSHEET_ID로 채운다 —
  // 매핑 실수로 주일 출석이 멈추지 않게. 내년 미리보기는 매핑대로 그대로 읽는다
  const current = kstYear(now);
  if (fallbackId && !Object.keys(map).some((y) => Number(y) <= current)) {
    map[current] = fallbackId;
    return { map, error: `GOOGLE_SPREADSHEET_IDS에 ${current}년이나 그 이전 시트가 없습니다`, configured: true };
  }
  return { map, error: null, configured: true };
}

// 쓰기 시트의 연도 — 올해, 없으면 올해보다 앞선 가장 최근 연도. 둘 다 없으면 올해(parseSheetMap이 GOOGLE_SPREADSHEET_ID로 채운다. 그것도 없으면 SheetYearNotFoundError)
// 올해보다 뒤의 연도(12월에 미리 넣은 내년)로는 절대 넘어가지 않는다 — 올해 기록이 내년 시트에 섞이지 않게
export function writableYear(map: SheetMap, now: Date): number {
  const current = kstYear(now);
  if (map[current]) return current;
  const earlier = Object.keys(map).map(Number).filter((y) => y < current);
  return earlier.length > 0 ? Math.max(...earlier) : current;
}

// 올해 시트 대신 지난 시트로 운영 중이면 그 안내, 아니면 null
export function fallbackWarning(map: SheetMap, now: Date): string | null {
  const current = kstYear(now);
  const year = writableYear(map, now);
  return year === current ? null : `${current}년 시트가 매핑에 없어 ${year}년 시트로 계속합니다`;
}

function idOf(map: SheetMap, year: number): string {
  const id = map[year];
  if (!id) throw new SheetYearNotFoundError(year);
  return id;
}

export function sheetIdForWrite(map: SheetMap, now: Date): string {
  return idOf(map, writableYear(map, now));
}

// 읽을 시트 — 연도를 안 주거나 올해면 쓰기 시트와 같은 곳, 다른 연도면 그 해 시트
export function sheetIdForRead(map: SheetMap, year: number | undefined, now: Date): string {
  if (year === undefined || year === kstYear(now)) return sheetIdForWrite(map, now);
  return idOf(map, year);
}

// 앱이 읽을 시트 — 매핑이 설정돼 있으면 sheetIdForRead, 없거나 깨졌으면 연도와 상관없이 쓰기 시트(한 시트 운영)
export function readSheetId(parsed: ParsedSheetMap, year: number | undefined, now: Date): string {
  return parsed.configured ? sheetIdForRead(parsed.map, year, now) : sheetIdForWrite(parsed.map, now);
}

// 이 연도의 시트가 따로 설정돼 있는지 — /members?year= 미리보기용. 올해는 언제나 있고, 다른 해는 매핑에 있을 때만.
// readSheetId와 달리 매핑이 없을 때 한 시트로 대신하지 않는다(올해 명단을 내년으로 보여 주지 않게)
export function hasSheetForYear(parsed: ParsedSheetMap, year: number, now: Date): boolean {
  return year === kstYear(now) || (parsed.configured && Boolean(parsed.map[year]));
}

// 'YYYY-MM-DD' → 연도
export function yearOfDate(date: string): number {
  return Number(date.slice(0, 4));
}

// 날짜가 든 쓰기(출석·말씀노트)는 한국 시간 올해 날짜만 받는다 — 지난해 시트는 읽기 전용
export function isWritableDate(date: string, now: Date): boolean {
  return yearOfDate(date) === kstYear(now);
}

// ?year= 값 — 없으면 null, 4자리 숫자가 아니면 'invalid'
export function parseYearParam(value: string | null): number | null | 'invalid' {
  if (value === null || value === '') return null;
  return /^\d{4}$/.test(value) ? Number(value) : 'invalid';
}

// 스크립트의 --year 2026 / --year=2026 — 없으면 null, 잘못되면 throw
export function yearArg(argv: string[]): number | null {
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg !== '--year' && !arg.startsWith('--year=')) continue;
    const value = arg === '--year' ? argv[i + 1] : arg.slice(7);
    if (!value || !/^\d{4}$/.test(value)) throw new Error(`--year는 4자리 연도여야 합니다: ${value ?? '(없음)'}`);
    return Number(value);
  }
  return null;
}

// --year와 그 값을 뺀 나머지 인자 — 위치 인자를 쓰는 스크립트용
export function withoutYearArg(argv: string[]): string[] {
  const rest: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--year') {
      i++;
      continue;
    }
    if (argv[i].startsWith('--year=')) continue;
    rest.push(argv[i]);
  }
  return rest;
}

export interface ScriptSheet {
  year: number;
  spreadsheetId: string;
  /** 깨진 JSON·지난 시트로 계속 등 사람이 알아야 할 것 */
  warnings: string[];
}

// 스크립트가 쓸 시트 — --year가 있으면 그 해, 없으면 쓰기 시트. env는 .env.local을 읽은 값
export function sheetForScript(
  env: Record<string, string | undefined>,
  argv: string[],
  now: Date,
): ScriptSheet {
  const { map, error } = parseSheetMap(env.GOOGLE_SPREADSHEET_IDS, env.GOOGLE_SPREADSHEET_ID, now);
  const warnings = error ? [error] : [];
  const requested = yearArg(argv);
  if (requested !== null && requested !== kstYear(now)) {
    return { year: requested, spreadsheetId: idOf(map, requested), warnings };
  }
  const warning = fallbackWarning(map, now);
  if (warning) warnings.push(warning);
  const year = writableYear(map, now);
  return { year, spreadsheetId: idOf(map, year), warnings };
}
