// 출석부 스프레드시트 탭 4개의 헤더(이름·순서) — verify-sheets.mjs와 prepare-next-year가 함께 쓴다.
// 코드(src/lib/sheets.ts·member-rows.ts 등)가 기대하는 구조와 같아야 한다. 다른 파일을 import하지 않는다.

export const SHEET_HEADERS = {
  Students: [
    'ID', 'Session', 'Grade', 'Class', 'Name', 'Phone', 'ParentPhone',
    'Address', 'Birthdate', 'School', 'Teacher', 'Notes', '출석률', '세례', 'gender', '장결지정일',
  ],
  Teachers: ['ID', 'Session', 'Team', 'Name', 'Phone', 'Address', 'Birthdate', 'Notes', 'Lunar', 'Class', 'Role'],
  Attendance: ['Date', 'Session', 'Grade', 'Class', 'StudentID', 'Name', 'Status', 'Timestamp', 'ect', 'Type'],
  SermonNotes: ['Date', 'Session', 'Grade', 'Class', 'StudentID', 'Name', 'Timestamp'],
};

export const SHEET_NAMES = Object.keys(SHEET_HEADERS);

/** 기대 헤더와 실제 헤더를 칸마다 비교 — 문제 목록 [{ col(1부터), expected, actual }] */
export function compareHeaders(sheetName, actual) {
  const expected = SHEET_HEADERS[sheetName];
  const problems = [];
  const max = Math.max(expected.length, actual.length);
  for (let i = 0; i < max; i++) {
    if (expected[i] !== actual[i]) problems.push({ col: i + 1, expected: expected[i], actual: actual[i] });
  }
  return problems;
}
