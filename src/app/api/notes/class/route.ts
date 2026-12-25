// 말씀노트 QR 화면 API — 비밀번호 없는 화면이라 토큰이 가리키는 반 안에서만 읽고 쓴다.
// 이름 외 개인정보는 내려주지 않으며, 날짜도 화면을 믿지 않고 서버에서 검증한다.

import { NextRequest, NextResponse } from 'next/server';
import { appendRow, readSheets, retireRowsWhere, SHEET } from '@/lib/sheets';
import { absentSinceOf, isCounted } from '@/lib/absence';
import { isNoteTarget, resolveClassToken } from '@/lib/notes-token';
import type { ClassKey } from '@/lib/notes-token';
import { getTodayInSeoul, toInputDateValue } from '@/lib/date';
import { checkableSundays } from '@/lib/notes-period';
import { logApiError } from '@/lib/log';
import { isWritableDate, SheetYearNotFoundError, yearOfDate } from '@/lib/sheet-year';

type Row = Record<string, string>;

function resolveClass(token: string, students: Row[]): ClassKey | null {
  const classes = new Map<string, ClassKey>();
  for (const r of students) {
    if (!isNoteTarget(r)) continue;
    classes.set(`${r.Session}-${r.Grade}-${r.Class}`, {
      session: r.Session,
      grade: r.Grade,
      class: r.Class,
    });
  }
  return resolveClassToken(token, [...classes.values()]);
}

function isInClass(r: Row, klass: ClassKey): boolean {
  return (
    isNoteTarget(r) &&
    r.Session === klass.session &&
    r.Grade === klass.grade &&
    r.Class === klass.class
  );
}

// 화면의 날짜 칩과 같은 기준 — 지금 기수의 지난 일요일(새 기수 시작 후 21일까지는 지난 기수 포함)만 허용.
// 형식·요일·미래·지난해·범위 밖 기수를 이 한 줄로 거른다
function isCheckableDate(date: string): boolean {
  return checkableSundays(toInputDateValue(getTodayInSeoul())).includes(date);
}

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token');
  const date = request.nextUrl.searchParams.get('date');

  if (!token || !date) {
    return NextResponse.json({ error: '토큰과 날짜는 필수입니다' }, { status: 400 });
  }
  if (!isCheckableDate(date)) {
    return NextResponse.json({ error: '날짜가 올바르지 않습니다' }, { status: 400 });
  }

  try {
    const [students, notes, attendance] = await readSheets(
      [SHEET.STUDENTS, SHEET.SERMON_NOTES, SHEET.ATTENDANCE],
      { year: yearOfDate(date) },
    );

    const klass = resolveClass(token, students);
    if (!klass) {
      return NextResponse.json({ error: '잘못된 주소입니다' }, { status: 404 });
    }

    const written = new Set(notes.filter((r) => r.Date === date).map((r) => r.StudentID));
    const present = new Set(
      attendance.filter((r) => r.Date === date && r.Status === '출석').map((r) => r.StudentID),
    );

    return NextResponse.json({
      ...klass,
      students: students
        .filter((r) => isInClass(r, klass))
        // 장결자는 그날 출석했거나 이미 체크된 날에만 — 체크된 사람을 숨기면 해제할 수 없다
        .filter((r) => written.has(r.ID) || isCounted(absentSinceOf(r), date, present.has(r.ID)))
        .map((r) => ({
          id: r.ID,
          name: r.Name,
          written: written.has(r.ID),
          present: present.has(r.ID),
        }))
        .sort((a, b) => a.name.localeCompare(b.name, 'ko')),
    });
  } catch (error) {
    if (error instanceof SheetYearNotFoundError) {
      return NextResponse.json({ error: `${error.year}년 시트가 없습니다` }, { status: 404 });
    }
    logApiError('[api/notes/class][GET]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}

interface SaveBody {
  token: string;
  date: string;
  studentId: string;
  /** 목표 상태 — 이미 그 상태면 no-op(멱등) */
  status: '작성' | '미작성';
}

export async function POST(request: NextRequest) {
  let body: Partial<SaveBody>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '요청 본문을 읽을 수 없습니다' }, { status: 400 });
  }

  const { token, date, studentId, status } = body;
  if (!token || !date || !studentId) {
    return NextResponse.json({ error: '필수 항목이 누락되었습니다' }, { status: 400 });
  }
  if (status !== '작성' && status !== '미작성') {
    return NextResponse.json({ error: 'status 값이 올바르지 않습니다' }, { status: 400 });
  }
  if (!isCheckableDate(date)) {
    return NextResponse.json({ error: '날짜가 올바르지 않습니다' }, { status: 400 });
  }
  // 체크 가능 날짜는 이미 올해 안이지만, 지난해 시트에 쓰지 않는다는 규칙을 여기서도 못 박는다
  if (!isWritableDate(date, new Date())) {
    return NextResponse.json({ error: '지난해 말씀노트는 고칠 수 없습니다' }, { status: 403 });
  }

  try {
    // 쓰기 시트(올해)를 읽는다 — 위에서 날짜가 올해임을 확인했고, retireRowsWhere가 이 행들로 같은 시트를 고친다
    const [students, notes] = await readSheets([SHEET.STUDENTS, SHEET.SERMON_NOTES]);
    const klass = resolveClass(token, students);
    if (!klass) {
      return NextResponse.json({ error: '잘못된 주소입니다' }, { status: 404 });
    }

    const student = students.find((r) => r.ID === studentId);
    if (!student || !isInClass(student, klass)) {
      return NextResponse.json({ error: '이 반 학생이 아닙니다' }, { status: 403 });
    }

    const isTarget = (r: Row) => r.Date === date && r.StudentID === studentId;

    if (status === '미작성') {
      // 동시 저장으로 생긴 중복 행까지 모두 해제한다 — 한 행만 지우면 체크가 되살아난다
      await retireRowsWhere(SHEET.SERMON_NOTES, notes, isTarget);
      return NextResponse.json({ status });
    }

    if (!notes.some(isTarget)) {
      await appendRow(SHEET.SERMON_NOTES, [
        date,
        student.Session,
        student.Grade,
        student.Class,
        student.ID,
        student.Name,
        new Date().toISOString(),
      ]);
    }
    return NextResponse.json({ status });
  } catch (error) {
    if (error instanceof SheetYearNotFoundError) {
      return NextResponse.json({ error: `${error.year}년 시트가 없습니다` }, { status: 404 });
    }
    logApiError('[api/notes/class][POST]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
