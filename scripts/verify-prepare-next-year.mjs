// 새해 시트 준비 순수 로직 검사 — 더미 명단으로 이월·빈 ID 채우기·새 시트 검사를 본다 (운영 시트 접근 없음)
// 실행: node scripts/verify-prepare-next-year.mjs

import assert from 'node:assert/strict';
import { SHEET_HEADERS } from './sheet-schema.mjs';
import {
  checkSheet,
  fillIds,
  objectsToRows,
  parseClassSheet,
  planClassImport,
  promoteStudents,
  resetTeachers,
  rowsToObjects,
} from './prepare-next-year-lib.mjs';
import { generateStudentId } from '../src/lib/member-id.ts';

const S = SHEET_HEADERS.Students;
const T = SHEET_HEADERS.Teachers;
const student = (o) => ({ ID: '', Session: '오전', Grade: '1', Class: '', Name: '', 출석률: '', 장결지정일: '', ...o });
const teacher = (o) => ({ ID: '', Session: '오전', Team: '', Name: '', Class: '', Role: '', ...o });

// ── 시트 값 ↔ 행 객체
{
  const values = [S, ['2026-1-1-001', '오전', '1', '1', '홍길동'], [], ['', '', '', '', '']];
  const rows = rowsToObjects(values);
  assert.equal(rows.length, 1, '빈 줄은 뺀다');
  assert.equal(rows[0].Name, '홍길동');
  assert.equal(rows[0].장결지정일, '', '없는 칸은 빈 문자열');
  assert.equal(rows[0].index, 0);
  assert.equal(rowsToObjects([S, [], ['x']])[0].index, 1, 'index는 빈 줄을 포함한 데이터 행 순서');
  assert.deepEqual(objectsToRows('Students', rows)[0].length, S.length);
  assert.deepEqual(rowsToObjects(undefined), []);
}

// ── 학생 이월
{
  const { rows, graduated, graduatedAbsent, unknownGrade } = promoteStudents([
    student({ ID: 'a', Grade: '1', Class: '2', Name: '홍길동', Teacher: '홍선생', 출석률: '80%' }),
    student({ ID: 'b', Grade: '2', Class: '1', Name: '김철수', 장결지정일: '2026-10-18' }),
    student({ ID: 'c', Grade: '3', Class: '1', Name: '이영희' }),
    student({ ID: 'd', Grade: '3', Class: '', Name: '박민수', 장결지정일: '2026-05-03' }),
    student({ ID: 'e', Grade: '새친구', Name: '최지우' }),
    student({ ID: 'f', Grade: '', Name: '정하나' }),
  ]);
  assert.deepEqual(rows.map((r) => [r.ID, r.Grade, r.Class, r.Teacher, r.출석률]), [
    ['a', '2', '', '', ''],
    ['b', '3', '', '', ''],
    ['e', '새친구', '', '', ''],
    ['f', '', '', '', ''],
  ], '1→2, 2→3, 3학년 제외, 새친구 유지, 반·담임 이름·출석률 비움, ID 유지');
  assert.equal(rows[1].장결지정일, '2026-10-18', '장결지정일은 지난해 날짜 그대로');
  assert.equal(graduated, 2);
  assert.equal(graduatedAbsent, 1, '3학년 장결자도 졸업으로 제외');
  assert.equal(unknownGrade.length, 1);
}

// ── 교사 이월
{
  const [t] = resetTeachers([teacher({ ID: 'T-2026-001', Team: '1학년교사', Name: '홍길동', Class: '3', Role: '담임' })]);
  assert.deepEqual([t.ID, t.Team, t.Class, t.Role], ['T-2026-001', '1학년교사', '', ''], 'Class·Role만 비움');
}

// ── 빈 ID 채우기
{
  const students = [
    student({ index: 0, ID: '2027-1-3-004', Grade: '1', Class: '3', Name: '홍길동' }),
    student({ index: 1, ID: '', Grade: '1', Class: '3', Name: '김철수' }),
    student({ index: 2, ID: '', Grade: '1', Class: '3', Name: '이영희' }),
    student({ index: 3, ID: '', Grade: '2', Class: '', Name: '박민수' }),
    student({ index: 4, ID: '', Grade: '새친구', Class: '', Name: '최지우' }),
    student({ index: 5, ID: '', Grade: '1', Class: '3', Name: '' }),
    student({ index: 6, ID: '2026-1-1-001', Grade: '2', Class: '1', Name: '정하나' }),
    student({ index: 7, ID: '', Grade: '2', Class: '1', Name: '정하나' }),
  ];
  const teachers = [
    teacher({ index: 0, ID: 'T-2026-005', Name: '홍선생' }),
    teacher({ index: 1, ID: '', Name: '김선생' }),
  ];
  const before = students.map((s) => s.ID);
  const { updates, skipped, duplicates } = fillIds({ students, teachers }, 2027);
  assert.deepEqual(updates.map((u) => [u.sheet, u.index, u.id]), [
    ['Students', 1, '2027-1-3-005'],
    ['Students', 2, '2027-1-3-006'],
    ['Students', 4, '2027-새친구-0-001'],
    ['Students', 7, '2027-2-1-001'],
    ['Teachers', 1, 'T-2027-001'],
  ], '빈 ID만, 대상 연도로, 같은 접두어 최대값+1을 이어서');
  assert.deepEqual(students.map((s) => s.ID), before, '입력 행을 바꾸지 않는다');
  assert.equal(updates[0].id, generateStudentId(2027, '1', '3', students), '앱과 같은 ID');
  assert.equal(skipped.length, 1, '반이 빈 학생은 건너뜀');
  assert.match(skipped[0], /박민수/);
  assert.equal(duplicates.length, 1, '세션·학년·이름이 같고 ID 빈 행이 있으면 중복 의심');
  const allowed = fillIds({ students, teachers }, 2027, { allowEmptyClass: true });
  assert.ok(allowed.updates.some((u) => u.id === '2027-2-0-001'), '--allow-empty-class면 반 자리에 0');
}

// ── 새 시트 검사
const okHeaders = Object.fromEntries(Object.entries(SHEET_HEADERS).map(([k, v]) => [k, [...v]]));
const base = {
  headers: okHeaders,
  toYear: 2027,
  students: [
    student({ ID: 'a', Grade: '2', Class: '1', Name: '홍길동' }),
    student({ ID: 'b', Grade: '2', Class: '1', Name: '김철수' }),
    student({ ID: 'c', Grade: '3', Class: '', Name: '이영희', 장결지정일: '2026-10-18' }),
    student({ ID: 'd', Grade: '새친구', Name: '최지우' }),
  ],
  teachers: [
    teacher({ ID: 'T-1', Team: '2학년교사', Class: '1', Role: '담임', Name: '홍선생' }),
    teacher({ ID: 'T-2', Team: '2학년교사', Class: '1', Role: '부담임', Name: '김선생' }),
  ],
};
{
  const r = checkSheet(base);
  assert.deepEqual(r.failures, []);
  assert.deepEqual(r.warnings, [], '장결자 반 없음은 정상');
  assert.equal(r.absentCount, 1);
  assert.deepEqual(r.summary, ['오전 2학년 1반: 2명 · 담임 홍선생 · 부담임 김선생', '오전 새친구: 1명']);
}
{
  const r = checkSheet({ ...base, students: [...base.students, student({ ID: '', Grade: '1', Class: '1', Name: '박민수' }), student({ ID: '', Name: '' })] });
  assert.equal(r.failures.length, 1, 'ID 빈 행은 실패(이름 없는 줄은 무시)');
  const dup = checkSheet({ ...base, teachers: [...base.teachers, teacher({ ID: 'T-1', Name: '정선생' })] });
  assert.equal(dup.failures.length, 1, 'ID 중복은 실패');
}
{
  const bad = { ...okHeaders, Teachers: SHEET_HEADERS.Teachers.slice(0, 9) };
  delete bad.SermonNotes;
  const r = checkSheet({ ...base, headers: bad });
  assert.equal(r.failures.length, 3, 'Teachers Class·Role 없음 2건 + SermonNotes 탭 없음');
}
{
  const r = checkSheet({
    ...base,
    students: [
      ...base.students,
      student({ ID: 'e', Grade: '2', Class: '', Name: '정하나' }),
      student({ ID: 'f', Grade: '2', Class: '', Name: '강다리', 장결지정일: '2026. 10. 18' }),
      student({ ID: 'g', Grade: '2', Class: '', Name: '윤마루', 장결지정일: '2027-01-03' }),
    ],
  });
  assert.equal(r.warnings.filter((w) => w.startsWith('반 미배정')).length, 2, '장결자 아닌 빈 반(형식 틀린 장결 포함)은 경고');
  assert.equal(r.warnings.filter((w) => w.startsWith('장결지정일 형식')).length, 1);
  assert.equal(r.warnings.filter((w) => w.includes('새해(2027)')).length, 1);
  assert.deepEqual(r.failures, [], '경고는 실패가 아니다');
}
{
  const fromStudents = [
    student({ ID: 'a', Grade: '1', Name: '홍길동' }),
    student({ ID: 'z', Grade: '1', Name: '늦게온' }),
    student({ ID: 'c', Grade: '3', Name: '이영희' }),
    student({ ID: 'y', Grade: '3', Name: '졸업생' }),
  ];
  const r = checkSheet({ ...base, fromStudents });
  assert.equal(r.warnings.filter((w) => w.startsWith('지난해 시트에만')).length, 1, '준비 뒤 올해 시트에 추가된 학생');
  assert.equal(r.warnings.filter((w) => w.startsWith('졸업생')).length, 1, '지난해 3학년이 새 시트에 있으면 경고');
}

// ── 반 편성 엑셀 읽기
const HEAD = ['세션', '학년', '반', '이름', '구분', '역할'];
{
  assert.match(parseClassSheet([['세션', '학년', '이름']]).headerError, /반, 구분, 역할/, '표준 형식이 아니면 읽기 전에 중단');
  const { headerError, errors, entries } = parseClassSheet([
    [...HEAD, '팀'],
    ['오전', '1학년', '3반', '홍길동', '학생', ''],
    [],
    ['오전', '1', '3', '홍선생', '교사', '담임'],
    ['오후', '', '', '김선생', '교사', '', '총무팀'],
    ['아침', '1', '3', '김철수', '학생', ''],
    ['오전', '4', '1', '이영희', '학생', ''],
    ['오전', '1', '', '박선생', '교사', '담임'],
    ['오후', '', '', '최선생', '교사', '', '인턴교사'],
    ['오전', '', '', '정선생', '교사', '', '교역자'],
  ]);
  assert.equal(headerError, '');
  assert.deepEqual(entries.map((e) => [e.line, e.grade, e.cls, e.team]), [[2, '1', '3', ''], [4, '1', '3', ''], [5, '', '', '총무팀'], [9, '', '', '인턴교사'], [10, '', '', '교역자']], '학년·반 단위 글자를 뗀다');
  assert.equal(errors.length, 3, '세션·학년 오류, 담임인데 반 없음');
  assert.match(errors[0], /엑셀 6행/);
}

// ── 반 편성 맞추기
{
  const students = [
    student({ index: 0, ID: 'a', Grade: '2', Class: '', Name: '홍길동' }),
    student({ index: 1, ID: 'b', Grade: '2', Class: '1', Name: '김철수' }),
    student({ index: 2, ID: 'c', Grade: '2', Class: '', Name: '이영희', 장결지정일: '2026-10-18' }),
    student({ index: 3, ID: 'd', Grade: '2', Class: '', Name: '동명이' }),
    student({ index: 4, ID: 'e', Grade: '2', Class: '', Name: '동명이' }),
    student({ index: 5, ID: 'f', Grade: '2', Class: '', Name: '박민수' }),
    student({ index: 6, ID: 'g', Grade: '3', Class: '2', Name: '정하나' }),
    student({ index: 7, ID: 'h', Grade: '3', Class: '', Name: '장결만', 장결지정일: '2026-03-01' }),
  ];
  const teachers = [
    teacher({ index: 0, ID: 'T-1', Team: '1학년교사', Name: '홍선생' }),
    teacher({ index: 1, ID: 'T-2', Team: '2학년교사', Name: '김선생', Class: '1', Role: '담임' }),
    teacher({ index: 2, ID: 'T-3', Team: '3학년교사', Name: '이선생' }),
  ];
  const { entries, errors } = parseClassSheet([
    HEAD,
    ['오전', '2', '2', '홍길동', '학생', ''],
    ['오전', '2', '3', '김철수', '학생', ''],
    ['오전', '2', '2', '이영희', '학생', ''],
    ['오전', '2', '1', '동명이', '학생', ''],
    ['오전', '3', '2', '정하나', '학생', ''],
    ['오전', '1', '1', '새학생', '학생', ''],
    ['오전', '1', '1', '같은줄', '학생', ''],
    ['오전', '1', '2', '같은줄', '학생', ''],
    ['오전', '2', '2', '홍선생', '교사', '담임'],
    ['오전', '2', '2', '김선생', '교사', '부담임'],
    ['오전', '1', '1', '새선생', '교사', '부담임'],
  ]);
  assert.deepEqual(errors, []);
  const before = JSON.stringify({ students, teachers });
  const plan = planClassImport({ entries, students, teachers });
  assert.deepEqual(plan.updates.map((u) => [u.sheet, u.index, u.changes]), [
    ['Students', 0, { Class: '2' }],
    ['Teachers', 0, { Team: '2학년교사', Class: '2', Role: '담임' }],
  ], '한 명과 맞고 반이 비어 있을 때만 채운다');
  assert.equal(plan.unchanged, 1, '이미 같은 반');
  assert.equal(plan.conflicts.length, 2, '다른 반·역할이 있으면 덮지 않는다(학생 1, 교사 1)');
  assert.equal(plan.absentInExcel.length, 1, '장결자는 반영하지 않고 보고');
  assert.equal(plan.ambiguous.length, 1, '동명이인은 반영하지 않는다');
  assert.equal(plan.excelDuplicates.length, 1, '엑셀 안 같은 사람 두 줄');
  assert.deepEqual(plan.newStudents.map((s) => [s.Grade, s.Class, s.Name, s.ID]), [['1', '1', '새학생', '']], '엑셀에만 있는 학생은 새 행 후보(ID 빈칸)');
  assert.deepEqual(plan.newTeachers.map((t) => [t.Team, t.Class, t.Role]), [['1학년교사', '1', '부담임']]);
  assert.deepEqual(plan.unassignedStudents.map((w) => w.includes('박민수')), [true], '시트에만 있는 학생(장결자 제외)은 반 미배정');
  assert.deepEqual(plan.teachersNotInExcel.map((w) => w.includes('이선생')), [true], '엑셀에 없는 교사는 연임 안 함 후보');
  assert.equal(JSON.stringify({ students, teachers }), before, '입력 행을 바꾸지 않는다');
  const [newRow] = objectsToRows('Students', plan.newStudents);
  assert.equal(newRow.length, S.length, '새 행도 헤더 순서 배열로');
  assert.equal(objectsToRows('Teachers', plan.newTeachers)[0].length, T.length);
}

// ── 반 편성: 새친구의 학년 배정·세션 이동은 새 행이 아니라 "이동 확인"으로 보고(같은 사람이 두 줄이 되지 않게)
{
  const entry = (o) => ({ session: '오전', grade: '1', cls: '1', name: '', kind: '학생', role: '', ...o });
  const students = [
    student({ ID: '2026-새친구-0-003', Grade: '새친구', Name: '홍길동' }),
    student({ ID: '2026-1-1-004', Session: '오전', Grade: '2', Name: '김철수' }),
  ];
  const teachers = [teacher({ ID: 'T-2026-001', Session: '오전', Name: '홍선생' })];
  const plan = planClassImport({
    entries: [
      entry({ grade: '1', cls: '2', name: '홍길동' }),
      entry({ session: '오후', grade: '2', cls: '1', name: '김철수' }),
      entry({ session: '오후', grade: '1', cls: '1', name: '홍선생', kind: '교사', role: '담임' }),
    ],
    students,
    teachers,
  });
  assert.equal(plan.newStudents.length, 0, '같은 이름이 시트에 있으면 새 학생 후보가 아니다');
  assert.equal(plan.newTeachers.length, 0, '세션을 옮긴 교사도 새 교사 후보가 아니다');
  assert.equal(plan.updates.length, 0, '이동은 쓰지 않는다');
  assert.equal(plan.moved.length, 3);
  assert.ok(plan.moved[0].includes('새친구') && plan.moved[0].includes('2026-새친구-0-003'), '시트의 새친구 행을 함께 보여 준다');
  assert.deepEqual(plan.unassignedStudents, [], '이동으로 보고한 학생을 반 미배정에 또 넣지 않는다');
  assert.deepEqual(plan.teachersNotInExcel, [], '이동으로 보고한 교사를 연임 안 함 후보에 또 넣지 않는다');
}

console.log('verify-prepare-next-year: 모든 검사 통과');
