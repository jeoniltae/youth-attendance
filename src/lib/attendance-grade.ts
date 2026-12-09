// 출석률(정수 %) → 출석등급(상·중·하·장결) 변환과 경계값 — 교적부 등급 컬럼과 RateBar 막대 색이 함께 쓴다.

/** 상 하한(%) — 49주 기준 40주 이상을 비율로 환산 */
export const GRADE_HIGH = 82;
/** 중 하한(%) — 49주 기준 11주 이상을 비율로 환산 */
export const GRADE_MID = 22;

export type AttendanceGrade = "상" | "중" | "하" | "장결";

/** 표에 보이는 출석률(정수 %)로 등급을 매긴다. 0%만 장결, 1% 이상은 하 */
export function attendanceGrade(rate: number): AttendanceGrade {
  if (rate >= GRADE_HIGH) return "상";
  if (rate >= GRADE_MID) return "중";
  if (rate > 0) return "하";
  return "장결";
}

const RANK: Record<AttendanceGrade | "새친구", number> = { 상: 4, 중: 3, 하: 2, 장결: 1, 새친구: 0 };

/** 정렬 순위 — 상 > 중 > 하 > 장결 > 새친구 */
export function gradeRank(grade: AttendanceGrade | "새친구"): number {
  return RANK[grade];
}
