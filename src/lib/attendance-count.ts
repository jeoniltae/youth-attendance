// 출석 집계 규칙 — 교적부·교사 현황 출석률 API(/api/stats/rates)와 교적부 엑셀 스크립트(scripts/export-registry-lib.mjs)가 함께 쓴다.
// 스크립트가 Node type stripping으로 바로 import하므로 이 파일은 다른 파일을 import하지 않는다(@/ 별칭도 쓰지 않는다).

type AttendanceRow = Record<string, string>;

/**
 * 'YYYY-MM-DD'가 일요일인지. 모든 출석 집계(출석률·반기 횟수·개근)는 주일만 센다 —
 * 평일 성탄절(12/25) 출석은 기록으로만 남는다. UTC로 고정해 서버 타임존에 영향받지 않는다.
 */
export function isSundayDate(date: string): boolean {
  return new Date(`${date}T00:00:00Z`).getUTCDay() === 0;
}

/**
 * 기간 내 인원별 주일 출석 '날짜 수'를 센다.
 * 같은 날 중복 행이 있어도 Set이라 1회로 센다.
 * 기록이 없는 인원은 키가 없으므로 쓰는 쪽에서 0으로 간주한다.
 */
export function countByMember(rows: AttendanceRow[], from: string, to: string): Record<string, number> {
  const datesById = new Map<string, Set<string>>();

  for (const r of rows) {
    if (r.Status !== '출석' || r.Date < from || r.Date > to) continue;
    if (!r.StudentID || !isSundayDate(r.Date)) continue;
    let set = datesById.get(r.StudentID);
    if (!set) datesById.set(r.StudentID, (set = new Set()));
    set.add(r.Date);
  }

  const counts: Record<string, number> = {};
  for (const [id, dates] of datesById) counts[id] = dates.size;
  return counts;
}

/** 기록이 하나라도 있는 주일 수 — 1년 출석률의 분모(실제 예배일) */
export function countServiceDays(rows: AttendanceRow[], from: string, to: string): number {
  const dates = new Set<string>();
  for (const r of rows) {
    if (r.Status !== '출석' || r.Date < from || r.Date > to) continue;
    if (isSundayDate(r.Date)) dates.add(r.Date);
  }
  return dates.size;
}

/** id → 출석률(정수 %). 분모가 0이면 빈 객체 — 출석 기록 없는 인원은 응답에 없으므로 쓰는 쪽에서 0%로 간주 */
export function ratesFromCounts(counts: Record<string, number>, total: number): Record<string, number> {
  const rates: Record<string, number> = {};
  if (total > 0) {
    for (const [id, count] of Object.entries(counts)) rates[id] = Math.round((count / total) * 100);
  }
  return rates;
}

/**
 * 오늘(YYYY-MM-DD, 한국 시간) 기준 집계 구간.
 * 1년: 1년 전 같은 날 ~ 오늘(양 끝 포함) / 반기: 올해 1~6월, 7~12월
 */
export function statsRanges(today: string) {
  const now = new Date(`${today}T00:00:00Z`);
  const yearAgo = new Date(now);
  yearAgo.setUTCFullYear(now.getUTCFullYear() - 1);
  const year = now.getUTCFullYear();
  return {
    yearAgo: yearAgo.toISOString().slice(0, 10),
    firstHalf: { from: `${year}-01-01`, to: `${year}-06-30` },
    secondHalf: { from: `${year}-07-01`, to: `${year}-12-31` },
  };
}
