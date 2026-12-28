// 새해 시트 준비(prepare-next-year.mjs)의 순수 로직 — 시트에 접속하지 않는다.
// 이월(진급·교사 반 비우기)·빈 ID 채우기·새 시트 검사. 실제 학생·교사 정보를 이 파일에 적지 않는다(public 저장소).
// 규칙의 근거: docs/plans/2026-12-20-yearly-sheet/spec.md, docs/yearly-sheet-operation.md

import { SHEET_HEADERS, SHEET_NAMES, compareHeaders } from './sheet-schema.mjs';
import { generateStudentId, generateTeacherId } from '../src/lib/member-id.ts';
import { absentSinceOf, needsClass } from '../src/lib/absence.ts';

const norm = (v) => String(v ?? '').trim();
const ABSENT = '장결지정일';
const NEXT_GRADE = { 1: '2', 2: '3' };

/** 시트 값(첫 줄 헤더) → 행 객체 목록. 모든 칸이 빈 줄은 뺀다. index는 데이터 행 순서(0부터, 시트 행 번호 = index + 2) */
export function rowsToObjects(values) {
  const [header = [], ...rows] = values ?? [];
  return rows
    .map((row, index) => ({ row, index }))
    .filter(({ row }) => row.some((cell) => norm(cell) !== ''))
    .map(({ row, index }) => {
      const obj = { index };
      header.forEach((name, i) => {
        obj[name] = row[i] == null ? '' : String(row[i]);
      });
      return obj;
    });
}

/** 행 객체 → 헤더 순서의 값 배열 (시트에 쓰는 모양) */
export function objectsToRows(sheetName, objects) {
  return objects.map((obj) => SHEET_HEADERS[sheetName].map((name) => obj[name] ?? ''));
}

export function describe(r) {
  const grade = norm(r.Grade);
  const where = grade === '' ? '' : grade === '새친구' ? ' 새친구' : ` ${grade}학년 ${norm(r.Class) || '-'}반`;
  return `${norm(r.Session) || '-'}${where} ${norm(r.Name) || '(이름 없음)'}${norm(r.ID) ? ` (ID ${norm(r.ID)})` : ''}`;
}

/**
 * 학생 이월 — 1→2, 2→3, 3학년은 졸업으로 뺀다(장결자 포함). 새친구는 그대로.
 * 반·담임 이름(Teacher)·출석률은 비우고 ID·장결지정일은 그대로 둔다. 알 수 없는 학년은 바꾸지 않고 보고한다.
 */
export function promoteStudents(students) {
  const rows = [];
  let graduated = 0;
  let graduatedAbsent = 0;
  const unknownGrade = [];
  for (const s of students) {
    const grade = norm(s.Grade);
    if (grade === '3') {
      graduated += 1;
      if (norm(s[ABSENT])) graduatedAbsent += 1;
      continue;
    }
    if (!NEXT_GRADE[grade] && grade !== '새친구') unknownGrade.push(describe(s));
    rows.push({ ...s, Grade: NEXT_GRADE[grade] ?? s.Grade, Class: '', Teacher: '', 출석률: '' });
  }
  return { rows, graduated, graduatedAbsent, unknownGrade };
}

/** 교사 이월 — 반 배정(Class·Role)만 비운다. 연임하지 않는 교사는 사람이 새 시트에서 지운다 */
export function resetTeachers(teachers) {
  return teachers.map((t) => ({ ...t, Class: '', Role: '' }));
}

/** 같은 사람이 두 번 들어간 것으로 보이는 묶음 — 이 중 ID 빈 행이 있을 때만 */
function suspectedDuplicates(rows, keyOf) {
  const groups = new Map();
  for (const r of rows) {
    const key = keyOf(r);
    groups.set(key, [...(groups.get(key) ?? []), r]);
  }
  return [...groups.values()]
    .filter((group) => group.length > 1 && group.some((r) => !norm(r.ID)))
    .map((group) => group.map(describe));
}

/**
 * 빈 ID 채우기 — 이름이 있고 ID가 빈 행만, 대상 시트 연도(year)로 만든다. 기존 ID는 바꾸지 않는다.
 * 반이 필요한데 빈 학생은 건너뛴다(allowEmptyClass면 앱처럼 반 자리에 0). 새친구는 반이 없는 게 정상이라 채운다.
 * 반환: { updates: [{ sheet, index, id, who }], skipped: [who], duplicates: [[who…]] }
 */
export function fillIds({ students, teachers }, year, { allowEmptyClass = false } = {}) {
  const updates = [];
  const skipped = [];
  const studentPool = students.map((r) => ({ ID: norm(r.ID) }));
  for (const s of students) {
    if (norm(s.ID) || !norm(s.Name)) continue;
    const grade = norm(s.Grade);
    const cls = norm(s.Class);
    if (needsClass(grade, cls) && !allowEmptyClass) {
      skipped.push(describe(s));
      continue;
    }
    const id = generateStudentId(year, grade, cls, studentPool);
    studentPool.push({ ID: id });
    updates.push({ sheet: 'Students', index: s.index, id, who: describe(s) });
  }
  const teacherPool = teachers.map((r) => ({ ID: norm(r.ID) }));
  for (const t of teachers) {
    if (norm(t.ID) || !norm(t.Name)) continue;
    const id = generateTeacherId(year, teacherPool);
    teacherPool.push({ ID: id });
    updates.push({ sheet: 'Teachers', index: t.index, id, who: describe(t) });
  }
  const duplicates = [
    ...suspectedDuplicates(students.filter((r) => norm(r.Name)), (r) => `${norm(r.Session)}|${norm(r.Grade)}|${norm(r.Name)}`),
    ...suspectedDuplicates(teachers.filter((r) => norm(r.Name)), (r) => `${norm(r.Session)}|${norm(r.Name)}`),
  ];
  return { updates, skipped, duplicates };
}

const SESSION_ORDER = { 오전: 0, 오후: 1 };
const GRADE_ORDER = { 1: 0, 2: 1, 3: 2, 새친구: 3 };
const order = (table, v) => table[v] ?? 9;

/** ID 빈 행(이름 있는 행만)과 중복 ID */
function idProblems(sheetName, rows) {
  const failures = [];
  const seen = new Map();
  for (const r of rows) {
    const id = norm(r.ID);
    if (!id) {
      if (norm(r.Name)) failures.push(`${sheetName} ID 빈 행: ${describe(r)} → --fill-ids`);
      continue;
    }
    seen.set(id, (seen.get(id) ?? 0) + 1);
  }
  for (const [id, count] of seen) if (count > 1) failures.push(`${sheetName} ID 중복: ${id} (${count}행)`);
  return failures;
}

/**
 * 새 시트 검사 — 실패(failures)가 있으면 Vercel 매핑에 넣지 않는다.
 * input: { headers: { 탭이름: 헤더 배열 | undefined(탭 없음) }, students, teachers, toYear, fromStudents? }
 * 반환: { failures, warnings, summary(반별 한 줄), absentCount }
 */
export function checkSheet({ headers, students, teachers, toYear, fromStudents }) {
  const failures = [];
  const warnings = [];

  for (const name of SHEET_NAMES) {
    const header = headers[name];
    if (!header) {
      failures.push(`탭 '${name}' 없음`);
      continue;
    }
    for (const p of compareHeaders(name, header)) {
      failures.push(`${name} ${p.col}열 헤더: 기대 '${p.expected ?? '(없음)'}' ↔ 실제 '${p.actual ?? '(없음)'}'`);
    }
  }

  const named = students.filter((r) => norm(r.Name));
  failures.push(...idProblems('Students', named), ...idProblems('Teachers', teachers));

  // 장결자: 반 없음이 정상. 지정일 형식이 틀리면 화면에서 장결로 읽지 않는다
  let absentCount = 0;
  for (const s of named) {
    const raw = norm(s[ABSENT]);
    if (!raw) continue;
    if (!absentSinceOf({ ...s, ID: norm(s.ID) || 'x' })) {
      warnings.push(`장결지정일 형식이 YYYY-MM-DD가 아님(장결로 읽지 않음): ${describe(s)} — 값 '${raw}'`);
      continue;
    }
    absentCount += 1;
    if (raw.startsWith(`${toYear}-`)) warnings.push(`장결지정일이 새해(${toYear}) 날짜 — 지난해 날짜 그대로여야 함: ${describe(s)}`);
  }

  for (const s of named) {
    const isAbsent = Boolean(absentSinceOf({ ...s, ID: norm(s.ID) || 'x' }));
    if (!isAbsent && needsClass(norm(s.Grade), norm(s.Class))) warnings.push(`반 미배정(확인 필요): ${describe(s)}`);
    if (!['1', '2', '3', '새친구'].includes(norm(s.Grade))) warnings.push(`알 수 없는 학년 '${norm(s.Grade)}': ${describe(s)}`);
  }

  if (fromStudents) {
    const toIds = new Set(named.map((r) => norm(r.ID)).filter(Boolean));
    for (const f of fromStudents) {
      const id = norm(f.ID);
      if (!id || !norm(f.Name)) continue;
      if (norm(f.Grade) === '3') {
        if (toIds.has(id)) warnings.push(`졸업생(지난해 3학년)이 새 시트에 있음: ${describe(f)}`);
      } else if (!toIds.has(id)) {
        warnings.push(`지난해 시트에만 있는 학생(준비 뒤 추가됐거나 빠짐): ${describe(f)}`);
      }
    }
  }

  // 반별 요약: 세션·학년·반 → 인원, 담임·부담임(팀 `<학년>학년교사` + Class + Role)
  const groups = new Map();
  for (const s of named) {
    if (absentSinceOf({ ...s, ID: norm(s.ID) || 'x' })) continue;
    const key = [norm(s.Session), norm(s.Grade), norm(s.Class)];
    const k = key.join('|');
    groups.set(k, { key, count: (groups.get(k)?.count ?? 0) + 1 });
  }
  const homeroom = (session, grade, cls, role) =>
    teachers
      .filter((t) => norm(t.Session) === session && norm(t.Team) === `${grade}학년교사` && norm(t.Class) === cls && norm(t.Role) === role)
      .map((t) => norm(t.Name))
      .sort((a, b) => a.localeCompare(b, 'ko'));
  const summary = [...groups.values()]
    .sort(
      (a, b) =>
        order(SESSION_ORDER, a.key[0]) - order(SESSION_ORDER, b.key[0]) ||
        order(GRADE_ORDER, a.key[1]) - order(GRADE_ORDER, b.key[1]) ||
        (Number(a.key[2]) || 99) - (Number(b.key[2]) || 99) ||
        a.key[2].localeCompare(b.key[2], 'ko'),
    )
    .map(({ key: [session, grade, cls], count }) => {
      if (grade === '새친구') return `${session} 새친구: ${count}명`;
      if (!cls) return `${session} ${grade}학년 반 미배정: ${count}명`;
      const head = homeroom(session, grade, cls, '담임');
      const sub = homeroom(session, grade, cls, '부담임');
      return `${session} ${grade}학년 ${cls}반: ${count}명 · 담임 ${head.join(', ') || '없음'} · 부담임 ${sub.join(', ') || '없음'}`;
    });

  return { failures, warnings, summary, absentCount };
}

// ── 반 편성 엑셀 반영 (--import-classes)
// 표준 형식: 시트 하나, 첫 줄 헤더 — 세션 · 학년 · 반 · 이름 · 구분(학생/교사) · 역할(담임/부담임) · 팀(선택)
export const CLASS_IMPORT_COLUMNS = ['세션', '학년', '반', '이름', '구분', '역할'];
const OPTIONAL_TEAM = '팀';
const TEAMS = ['교역자', '총무팀', '예배지원팀', '1학년교사', '2학년교사', '3학년교사', '인턴교사', '새친구반'];

// "1학년"·"1" → "1", "3반"·"3" → "3"
const stripUnit = (v) => norm(v).replace(/(학년|반)$/, '').trim();

/**
 * 엑셀 값(첫 줄 헤더) → 반 편성 항목. 필수 열이 없으면 headerError, 값이 틀린 줄은 errors(엑셀 행 번호와 함께).
 * 반환: { headerError, errors, entries: [{ line, session, grade, cls, name, kind, role, team }] }
 */
export function parseClassSheet(values) {
  const [header = [], ...rows] = values ?? [];
  const names = header.map(norm);
  const missing = CLASS_IMPORT_COLUMNS.filter((c) => !names.includes(c));
  if (missing.length > 0) return { headerError: `표준 형식이 아님 — 없는 열: ${missing.join(', ')}`, errors: [], entries: [] };
  const col = (row, name) => (names.includes(name) ? norm(row[names.indexOf(name)]) : '');

  const errors = [];
  const entries = [];
  rows.forEach((row, i) => {
    const line = i + 2;
    if (!row.some((cell) => norm(cell) !== '')) return;
    const entry = {
      line,
      session: col(row, '세션'),
      grade: stripUnit(col(row, '학년')),
      cls: stripUnit(col(row, '반')),
      name: col(row, '이름'),
      kind: col(row, '구분'),
      role: col(row, '역할'),
      team: col(row, OPTIONAL_TEAM),
    };
    const problems = [];
    if (!['오전', '오후'].includes(entry.session)) problems.push(`세션 '${entry.session}'`);
    if (!entry.name) problems.push('이름 없음');
    if (!['학생', '교사'].includes(entry.kind)) problems.push(`구분 '${entry.kind}'`);
    if (entry.grade && !['1', '2', '3', '새친구'].includes(entry.grade)) problems.push(`학년 '${entry.grade}'`);
    if (entry.kind === '학생' && !entry.grade) problems.push('학생인데 학년 없음');
    if (entry.kind === '학생' && entry.role) problems.push('학생인데 역할 있음');
    if (entry.role && !['담임', '부담임'].includes(entry.role)) problems.push(`역할 '${entry.role}'`);
    if (entry.role && !['1', '2', '3'].includes(entry.grade)) problems.push('담임·부담임인데 학년(1~3) 없음');
    if (entry.role && !entry.cls) problems.push('담임·부담임인데 반 없음');
    if (entry.team && !TEAMS.includes(entry.team)) problems.push(`팀 '${entry.team}'`);
    if (problems.length > 0) errors.push(`엑셀 ${line}행 ${entry.name || '(이름 없음)'}: ${problems.join(', ')}`);
    else entries.push(entry);
  });
  return { headerError: '', errors, entries };
}

function teamOf(entry, current) {
  if (entry.team) return entry.team;
  if (['1', '2', '3'].includes(entry.grade)) return `${entry.grade}학년교사`;
  if (entry.grade === '새친구') return '새친구반';
  return current;
}

const entryWho = (e) => `엑셀 ${e.line}행 ${e.session} ${e.grade ? (e.grade === '새친구' ? '새친구' : `${e.grade}학년`) : ''}${e.cls ? ` ${e.cls}반` : ''} ${e.name} (${e.kind})`.replace(/\s+/g, ' ');

/**
 * 반 편성 항목을 새해 시트 행과 맞춘다 — 학생은 세션·학년·이름, 교사는 세션·이름.
 * 손으로 고친 값을 지키기 위해 이미 다른 반·역할이 있으면 덮지 않고 conflicts로 보고한다.
 * 반환: { updates: [{ sheet, index, changes, who }], newStudents, newTeachers, unchanged,
 *         ambiguous, conflicts, absentInExcel, excelDuplicates, unassignedStudents, teachersNotInExcel }
 */
export function planClassImport({ entries, students, teachers }) {
  const plan = {
    updates: [], newStudents: [], newTeachers: [], unchanged: 0,
    ambiguous: [], moved: [], conflicts: [], absentInExcel: [], excelDuplicates: [],
    unassignedStudents: [], teachersNotInExcel: [],
  };
  const studentKey = (session, grade, name) => `${norm(session)}|${stripUnit(grade)}|${norm(name)}`;
  const teacherKey = (session, name) => `${norm(session)}|${norm(name)}`;
  const keyOfEntry = (e) => (e.kind === '학생' ? `S|${studentKey(e.session, e.grade, e.name)}` : `T|${teacherKey(e.session, e.name)}`);

  // 엑셀 안에서 같은 사람이 두 번 나오면 어느 쪽이 맞는지 모르므로 둘 다 반영하지 않는다
  const counts = new Map();
  for (const e of entries) counts.set(keyOfEntry(e), (counts.get(keyOfEntry(e)) ?? 0) + 1);
  const seen = new Set();
  const matchedStudents = new Set();
  const matchedTeachers = new Set();

  for (const e of entries) {
    const key = keyOfEntry(e);
    if (counts.get(key) > 1) {
      if (!seen.has(key)) plan.excelDuplicates.push(entries.filter((x) => keyOfEntry(x) === key).map(entryWho).join(' / '));
      seen.add(key);
      continue;
    }

    if (e.kind === '학생') {
      const rows = students.filter((r) => norm(r.Name) && studentKey(r.Session, r.Grade, r.Name) === studentKey(e.session, e.grade, e.name));
      rows.forEach((r) => matchedStudents.add(r));
      // 세션·학년이 달라도 같은 이름이 시트에 있으면 새 사람이 아니라 이동(새친구의 학년 배정, 세션 변경)일 수 있다 —
      // 새 행으로 넣으면 같은 사람이 두 줄이 되므로 반영하지 않고 보고한다
      const sameName = rows.length === 0 ? students.filter((r) => norm(r.Name) === norm(e.name)) : [];
      if (sameName.length > 0) {
        sameName.forEach((r) => matchedStudents.add(r));
        plan.moved.push(`${entryWho(e)} — 시트: ${sameName.map(describe).join(' / ')}`);
      } else if (rows.length === 0) {
        plan.newStudents.push({ ID: '', Session: e.session, Grade: e.grade, Class: e.cls, Name: e.name, who: entryWho(e) });
      } else if (rows.length > 1) {
        plan.ambiguous.push(`${entryWho(e)} — 시트에 ${rows.length}명: ${rows.map(describe).join(' / ')}`);
      } else {
        const r = rows[0];
        const current = norm(r.Class);
        if (norm(r[ABSENT])) {
          plan.absentInExcel.push(`${describe(r)} — 장결자인데 반 편성(${e.cls || '반 없음'})에 있음, 해제 대상인지 확인`);
        } else if (current === e.cls) {
          plan.unchanged += 1;
        } else if (current) {
          plan.conflicts.push(`${describe(r)} — 시트 ${current}반 ↔ 엑셀 ${e.cls || '반 없음'}, 덮지 않음`);
        } else if (e.cls) {
          plan.updates.push({ sheet: 'Students', index: r.index, changes: { Class: e.cls }, who: describe(r) });
        } else {
          plan.unchanged += 1;
        }
      }
      continue;
    }

    const rows = teachers.filter((r) => norm(r.Name) && teacherKey(r.Session, r.Name) === teacherKey(e.session, e.name));
    rows.forEach((r) => matchedTeachers.add(r));
    const sameNameTeachers = rows.length === 0 ? teachers.filter((r) => norm(r.Name) === norm(e.name)) : [];
    if (sameNameTeachers.length > 0) {
      sameNameTeachers.forEach((r) => matchedTeachers.add(r));
      plan.moved.push(`${entryWho(e)} — 시트: ${sameNameTeachers.map(describe).join(' / ')}`);
    } else if (rows.length === 0) {
      plan.newTeachers.push({ ID: '', Session: e.session, Team: teamOf(e, ''), Name: e.name, Class: e.cls, Role: e.role, who: entryWho(e) });
    } else if (rows.length > 1) {
      plan.ambiguous.push(`${entryWho(e)} — 시트에 ${rows.length}명: ${rows.map(describe).join(' / ')}`);
    } else {
      const r = rows[0];
      const want = { Team: teamOf(e, norm(r.Team)), Class: e.cls, Role: e.role };
      const clash = ['Class', 'Role'].filter((k) => norm(r[k]) && norm(r[k]) !== want[k]);
      if (clash.length > 0) {
        plan.conflicts.push(`${describe(r)} — 시트 ${clash.map((k) => `${k} '${norm(r[k])}'`).join(', ')} ↔ 엑셀 ${clash.map((k) => `'${want[k] || '(빈칸)'}'`).join(', ')}, 덮지 않음`);
        continue;
      }
      const changes = Object.fromEntries(Object.entries(want).filter(([k, v]) => norm(r[k]) !== v));
      if (Object.keys(changes).length === 0) plan.unchanged += 1;
      else plan.updates.push({ sheet: 'Teachers', index: r.index, changes, who: describe(r) });
    }
  }

  for (const r of students) {
    if (!norm(r.Name) || matchedStudents.has(r) || norm(r[ABSENT])) continue;
    if (needsClass(norm(r.Grade), norm(r.Class))) plan.unassignedStudents.push(describe(r));
  }
  for (const r of teachers) {
    if (norm(r.Name) && !matchedTeachers.has(r)) plan.teachersNotInExcel.push(describe(r));
  }
  return plan;
}
