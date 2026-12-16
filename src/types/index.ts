// 프로젝트 전역 타입 정의

export type Session = '오전' | '오후';
export type MemberType = 'student' | 'teacher';

export interface Student {
  id: string;
  session: Session;
  grade: string;
  class: string;
  name: string;
  phone: string;
  parentPhone: string;
  address: string;
  birthdate: string;
  school: string;
  teacher: string;
  notes: string;
  attendanceRate: string;
  baptism: string;
  gender: string;
  /** 장결 지정일(YYYY-MM-DD). 비어 있거나 없으면 장결이 아니다 — 판단은 lib/absence.ts */
  absentSince?: string;
}

export interface Teacher {
  id: string;
  session: Session;
  team: string;
  name: string;
  phone: string;
  address: string;
  birthdate: string;
  notes: string;
  /** true면 birthdate가 음력 날짜 — 생일자 조회에서 해당 연도 양력으로 환산해 표시 */
  lunarBirthdate: boolean;
  /** 담당 반 번호(Students.Class와 같은 형식). 빈 값이면 미배정 — 학년은 team(`N학년교사`)에서 얻는다 */
  homeroomClass: string;
  homeroomRole: HomeroomRole;
}

export type HomeroomRole = "" | "담임" | "부담임";

/** 출석체크·출석 현황용 명단 — 연락처·주소·생년월일 같은 개인정보를 뺀 필드만 (/api/roster) */
export type RosterStudent = Pick<Student, 'id' | 'session' | 'grade' | 'class' | 'name' | 'absentSince'>;
export type RosterTeacher = Pick<
  Teacher,
  'id' | 'session' | 'team' | 'name' | 'homeroomClass' | 'homeroomRole'
>;

/** 생일자 화면용 — 생년 없이 월·일만(`MM-DD`), 연락처·주소 없음 (/api/birthdays) */
export type BirthdayStudent = Pick<Student, 'id' | 'grade' | 'class' | 'name'> & {
  birthMonthDay: string;
};
export type BirthdayTeacher = Pick<Teacher, 'id' | 'name' | 'lunarBirthdate'> & {
  birthMonthDay: string;
};

export interface AttendanceRecord {
  date: string;
  session: Session;
  grade: string;
  class: string;
  studentId: string;
  name: string;
  status: '출석';
  timestamp: string;
  note: string;
  type: MemberType;
}
