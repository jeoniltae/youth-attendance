// 장결자 화면 집계 — 장결자·후보의 마지막 출석일, 연속 결석 주 수, 지정 후 출석 횟수 (순수 함수)

import { absentSinceOf } from '@/lib/absence';
import { isSundayDate } from '@/lib/attendance-count';

/** 예배가 있던 주일을 이만큼 연속으로 결석하면 장결 후보 */
export const CANDIDATE_WEEKS = 12;
/** 마지막 출석이 예배가 있던 최근 주일 이만큼 안이면 "다시 출석한 학생"으로 알린다 */
const RECENT_WEEKS = 4;

type Row = Record<string, string>;

export interface AbsenceStat {
  /** 올해 마지막 출석일(평일 성탄절 포함). 없으면 '' */
  lastDate: string;
  /** 마지막 주일 출석 뒤로 연속 결석한 주일 수 — 평일 성탄절은 세지 않는다 */
  missedWeeks: number;
  /** 지정일부터 출석한 횟수. 후보는 0 */
  attendedSince: number;
  /** 다시 출석한 학생 알림에 넣을지 */
  recent: boolean;
}

export interface AbsenceOverview {
  /** 올해 예배가 있던 주일 수(오늘 제외) — 후보가 왜 비어 있는지 알려 줄 때 쓴다 */
  serviceWeeks: number;
  /** 장결자와 후보만 담는다 */
  stats: Record<string, AbsenceStat>;
  candidateIds: string[];
}

/**
 * students는 볼 세션의 학생 행, attendance는 세션 구분 없는 전체 출석 행, today는 한국 시간 'YYYY-MM-DD'.
 * 결석은 오늘을 빼고 센다 — 주일 아침 첫 체크가 들어오는 순간 아직 체크하지 않은 모두가
 * 한 주 더 결석한 것으로 세어져 후보가 갑자기 늘기 때문이다. 오늘 출석은 출석으로 인정한다.
 */
export function buildAbsenceOverview(students: Row[], attendance: Row[], today: string): AbsenceOverview {
  const yearStart = `${today.slice(0, 4)}-01-01`;
  const datesById = new Map<string, Set<string>>();
  const sundaySet = new Set<string>();
  for (const r of attendance) {
    if (r.Status !== '출석' || !r.StudentID || r.Date < yearStart || r.Date > today) continue;
    let dates = datesById.get(r.StudentID);
    if (!dates) datesById.set(r.StudentID, (dates = new Set()));
    dates.add(r.Date);
    if (r.Date < today && isSundayDate(r.Date)) sundaySet.add(r.Date);
  }
  const sundays = [...sundaySet].sort();
  const recentFrom = sundays.slice(-RECENT_WEEKS)[0] ?? '';

  const stats: Record<string, AbsenceStat> = {};
  const candidateIds: string[] = [];
  for (const row of students) {
    if (!row.ID) continue;
    const since = absentSinceOf(row);
    const dates = [...(datesById.get(row.ID) ?? [])].sort();
    const lastDate = dates.at(-1) ?? '';
    const lastSunday = dates.filter(isSundayDate).at(-1) ?? '';
    const missedWeeks = sundays.filter((date) => date > lastSunday).length;
    const isCandidate = !since && missedWeeks >= CANDIDATE_WEEKS;
    if (!since && !isCandidate) continue;

    const attendedSince = since ? dates.filter((date) => date >= since).length : 0;
    stats[row.ID] = {
      lastDate,
      missedWeeks,
      attendedSince,
      recent: attendedSince > 0 && lastDate >= recentFrom,
    };
    if (isCandidate) candidateIds.push(row.ID);
  }
  return { serviceWeeks: sundays.length, stats, candidateIds };
}
