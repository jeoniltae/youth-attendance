// 한국 시간(Asia/Seoul) 기준 오늘 날짜 계산 및 포맷

export function getTodayInSeoul(): Date {
  const seoulString = new Date().toLocaleString('en-US', { timeZone: 'Asia/Seoul' });
  return new Date(seoulString);
}

const WEEKDAY_LABELS = ['일', '월', '화', '수', '목', '금', '토'];

export function formatDateLabel(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}(${WEEKDAY_LABELS[date.getDay()]})`;
}

// 연도를 뺀 짧은 표기 — "08-09(일)".
// 조회 컨트롤처럼 폭이 빠듯한 곳에서만 쓴다. 이 앱은 설계상 올해만 조회할 수 있어
// (과거 연도는 별도 스프레드시트 — docs/yearly-sheet-operation.md) 연도가 항상 같은 값이라
// 정보량이 없다. 화면 어디서든 연도를 보여야 하는 곳은 formatDateLabel을 그대로 쓸 것.
export function formatDateLabelShort(date: Date): string {
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${m}-${d}(${WEEKDAY_LABELS[date.getDay()]})`;
}

export function toInputDateValue(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** 'YYYY-MM-DD' → "3월 14일" */
export function monthDayLabel(value: string): string {
  const [, m, d] = value.split('-').map(Number);
  return `${m}월 ${d}일`;
}

export function parseInputDate(value: string): Date {
  const [y, m, d] = value.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(value: string, days: number): string {
  const date = parseInputDate(value);
  date.setDate(date.getDate() + days);
  return toInputDateValue(date);
}

// from~to(양끝 포함, 'YYYY-MM-DD') 구간의 일요일 수.
// 날짜 문자열을 UTC로 고정해 다루므로 서버 타임존에 영향받지 않는다.
export function countSundays(from: string, to: string): number {
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);

  // 구간의 첫 일요일로 이동 (getUTCDay: 0=일요일)
  cursor.setUTCDate(cursor.getUTCDate() + ((7 - cursor.getUTCDay()) % 7));
  if (cursor > end) return 0;

  return Math.floor((end.getTime() - cursor.getTime()) / (7 * 24 * 60 * 60 * 1000)) + 1;
}

// 기준일(미포함 아님, 당일이 일요일이면 당일 포함)로부터 가장 가까운 과거(또는 당일) 일요일
export function mostRecentSunday(from: Date = getTodayInSeoul()): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  d.setDate(d.getDate() - d.getDay()); // getDay() 0=일요일
  return d;
}

// 최근 일요일(예배일) 목록 — 오늘 기준 가장 최근 일요일부터 과거로 weeks개, 최신이 앞
// 값은 'YYYY-MM-DD' 문자열. 미래는 포함되지 않는다.
export function recentSundays(weeks = 53, from: Date = getTodayInSeoul()): string[] {
  const base = mostRecentSunday(from);
  return Array.from({ length: weeks }, (_, i) => {
    const d = new Date(base);
    d.setDate(d.getDate() - i * 7);
    return toInputDateValue(d);
  });
}

// 올해(오늘 연도) 지난 일요일 목록 — 최신이 맨 앞, 미래·작년 미포함
// 연초라 올해 일요일이 아직 없으면 빈 배열
export function sundaysThisYear(from: Date = getTodayInSeoul()): string[] {
  const year = from.getFullYear();
  return recentSundays(53, from).filter((d) => Number(d.slice(0, 4)) === year);
}

// 올해 12월 25일 — 요일과 관계없이 성탄절 예배가 있어 주일이 아니어도 출석을 받는다
function christmasOf(from: Date): Date {
  return new Date(from.getFullYear(), 11, 25);
}

// 출석을 체크·조회할 가장 최근 예배일 — 최근 일요일과 올해 지난(당일 포함) 12/25 중 늦은 날.
// 지난해 12/25는 볼 필요가 없다. 평일 성탄절 뒤에는 12/31 안에 반드시 일요일이 있다.
export function mostRecentServiceDate(from: Date = getTodayInSeoul()): Date {
  const sunday = mostRecentSunday(from);
  const christmas = christmasOf(from);
  return christmas <= from && christmas > sunday ? christmas : sunday;
}

// 올해 지난 예배일 목록(일요일 + 평일 12/25) — 최신이 맨 앞. 하루 조회·출석 수정용이다.
// 기간·집계는 주일만 세므로 sundaysThisYear를 쓴다.
export function serviceDatesThisYear(from: Date = getTodayInSeoul()): string[] {
  const sundays = sundaysThisYear(from);
  const christmas = christmasOf(from);
  if (christmas > from || christmas.getDay() === 0) return sundays;
  return [...sundays, toInputDateValue(christmas)].sort().reverse();
}
