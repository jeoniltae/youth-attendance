// 장기결석자(장결) 규칙 — 모든 화면과 API가 이 파일의 같은 기준을 쓴다.
// 검사 스크립트(scripts/verify-absence.mjs)가 Node로 바로 실행하므로 다른 파일을 import하지 않는다.

/** Students 시트 P1 머리글. 날짜가 있으면 장결, 비어 있으면 아니다 */
export const ABSENT_SINCE_HEADER = '장결지정일';

/**
 * 시트 행의 장결 지정일. 실제 있는 `YYYY-MM-DD` 날짜가 아니면 ''(장결 아님) —
 * 잘못 입력한 값이나 빠진 열 때문에 학생이 명단에서 조용히 사라지지 않게 한다.
 * ID가 없는 행도 '' — 출석을 기록할 수 없는 행이라 "확인 필요"에 그대로 보여야 한다.
 */
export function absentSinceOf(row: Record<string, string>): string {
  if (!row.ID) return '';
  const value = (row[ABSENT_SINCE_HEADER] ?? '').trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return '';
  const time = Date.parse(`${value}T00:00:00Z`);
  // 2026-02-30처럼 넘치는 날짜는 다른 날로 밀리므로 되돌려 비교한다
  return !Number.isNaN(time) && new Date(time).toISOString().slice(0, 10) === value ? value : '';
}

/** 그 예배일의 인원에 넣을 학생인지 — 장결이 아니거나, 지정일 전이거나, 그날 출석했으면 넣는다 */
export function isCounted(absentSince: string | undefined, date: string, attended: boolean): boolean {
  return !absentSince || date < absentSince || attended;
}

/** 예배일들 중 이 학생을 인원에 넣을 날 수 — 기간 출석률의 분모 */
export function countTargets(
  absentSince: string,
  dates: string[],
  attendedOn: (date: string) => boolean,
): number {
  return dates.filter((date) => isCounted(absentSince, date, attendedOn(date))).length;
}

/** 반이 있어야 명단에 나오는데 비어 있는 학생인지 — 새친구는 반이 없는 게 정상이다 */
export function needsClass(grade: string, cls: string): boolean {
  return grade !== '' && grade !== '새친구' && !cls;
}
