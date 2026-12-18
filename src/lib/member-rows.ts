// 시트 행 → 화면별 명단 객체 — 화면이 쓰는 필드만 담아 연락처·주소가 필요 없는 API로 새지 않게 한다

import { absentSinceOf } from '@/lib/absence';
import { homeroomFromRow } from '@/lib/homeroom';
import type {
  BirthdayStudent,
  BirthdayTeacher,
  RosterStudent,
  RosterTeacher,
  Session,
  Student,
} from '@/types';

/** 출석체크·출석 현황용 학생 — 개인정보 없음. 장결자도 내려주고 화면이 거른다(검색·지난 기간 계산에 필요) */
export function toRosterStudent(row: Record<string, string>): RosterStudent {
  return {
    id: row.ID,
    session: row.Session as Session,
    grade: row.Grade,
    class: row.Class,
    name: row.Name,
    absentSince: absentSinceOf(row),
  };
}

/** 출석체크·출석 현황·교적부 담임 표시용 교사 — 개인정보 없음 */
export function toRosterTeacher(row: Record<string, string>): RosterTeacher {
  return {
    id: row.ID,
    session: row.Session as Session,
    team: row.Team,
    name: row.Name,
    ...homeroomFromRow(row),
  };
}

// `YYYY-MM-DD` → `MM-DD` — 생일자 화면은 생년을 쓰지 않는다(음력 환산도 올해 기준)
function monthDayOf(birthdate: string | undefined): string {
  return (birthdate ?? '').split('-').slice(1).join('-');
}

export function toBirthdayStudent(row: Record<string, string>): BirthdayStudent {
  return {
    id: row.ID,
    grade: row.Grade,
    class: row.Class,
    name: row.Name,
    birthMonthDay: monthDayOf(row.Birthdate),
  };
}

export function toBirthdayTeacher(row: Record<string, string>): BirthdayTeacher {
  return {
    id: row.ID,
    name: row.Name,
    birthMonthDay: monthDayOf(row.Birthdate),
    lunarBirthdate: row.Lunar === 'TRUE',
  };
}

/** 교적부용 학생 전체 필드 — 교역자용 API(/api/registry)에서만 쓴다 */
export function toFullStudent(row: Record<string, string>): Student {
  return {
    id: row.ID,
    session: row.Session as Session,
    grade: row.Grade,
    class: row.Class,
    name: row.Name,
    phone: row.Phone,
    parentPhone: row.ParentPhone,
    address: row.Address,
    birthdate: row.Birthdate,
    school: row.School,
    teacher: row.Teacher,
    notes: row.Notes,
    attendanceRate: row['출석률'],
    baptism: row['세례'],
    gender: row.gender,
  };
}
