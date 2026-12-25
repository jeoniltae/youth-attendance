import { NextRequest, NextResponse } from 'next/server';
import { readSheet, appendRow, sheetYearAvailable, SHEET } from '@/lib/sheets';
import { absentSinceOf } from '@/lib/absence';
import { generateStudentId } from '@/lib/member-id';
import { kstYear, parseYearParam } from '@/lib/sheet-year';
import type { Session, Student } from '@/types';
import { requireRole } from '@/lib/auth';
import { logApiError } from '@/lib/log';

const SESSIONS: Session[] = ['오전', '오후'];

function toStudent(row: Record<string, string>): Student {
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
    absentSince: absentSinceOf(row),
  };
}

export function studentToRow(student: Student): string[] {
  return [
    student.id,
    student.session,
    student.grade,
    student.class,
    student.name,
    student.phone,
    student.parentPhone,
    student.address,
    student.birthdate,
    student.school,
    student.teacher,
    student.notes,
    student.attendanceRate,
    student.baptism,
    student.gender,
  ];
}


export async function GET(request: NextRequest) {
  const denied = await requireRole(request, ['admin']);
  if (denied) return denied;

  const session = request.nextUrl.searchParams.get('session');

  if (!session) {
    return NextResponse.json({ error: '세션은 필수입니다' }, { status: 400 });
  }
  if (!SESSIONS.includes(session as Session)) {
    return NextResponse.json({ error: '세션 값이 올바르지 않습니다' }, { status: 400 });
  }

  // ?year= — /members 미리보기(읽기 전용). 숫자가 아니면 400, 그 연도 시트가 설정돼 있지 않으면 404
  const year = parseYearParam(request.nextUrl.searchParams.get('year'));
  if (year === 'invalid') {
    return NextResponse.json({ error: '연도 값이 올바르지 않습니다' }, { status: 400 });
  }
  if (year !== null && !sheetYearAvailable(year)) {
    return NextResponse.json({ error: `${year}년 시트가 없습니다` }, { status: 404 });
  }

  try {
    const rows = await readSheet(SHEET.STUDENTS, { year: year ?? undefined });
    const students = rows.filter((r) => r.Session === session).map(toStudent);
    return NextResponse.json({ students });
  } catch (error) {
    logApiError('[api/students][GET]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}

interface CreateStudentBody {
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
  /** 같은 이름의 장결자가 있다는 안내를 보고도 등록할 때 true */
  allowSameName: boolean;
}

export async function POST(request: NextRequest) {
  const denied = await requireRole(request, ['admin']);
  if (denied) return denied;

  let body: Partial<CreateStudentBody>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '요청 본문을 읽을 수 없습니다' }, { status: 400 });
  }

  const { session, grade, name } = body;
  if (!session || !grade || !name) {
    return NextResponse.json({ error: '필수 항목이 누락되었습니다 (session, grade, name)' }, { status: 400 });
  }
  if (!SESSIONS.includes(session)) {
    return NextResponse.json({ error: '세션 값이 올바르지 않습니다' }, { status: 400 });
  }

  try {
    const allRows = await readSheet(SHEET.STUDENTS);
    // 다시 나온 장결자를 새 학생으로 등록하는 실수를 막는다. 화면은 한 세션 명단만 있어 여기서 두 세션을 함께 본다
    const sameName = allRows.filter((r) => absentSinceOf(r) && r.Name.trim() === name.trim());
    if (sameName.length > 0 && body.allowSameName !== true) {
      return NextResponse.json(
        {
          error: '같은 이름의 장결자가 있습니다',
          sameName: sameName.map((r) => ({ session: r.Session, grade: r.Grade, class: r.Class })),
        },
        { status: 409 },
      );
    }
    const id = generateStudentId(kstYear(new Date()), grade, body.class ?? '', allRows);
    const student: Student = {
      id,
      session,
      grade,
      class: body.class ?? '',
      name,
      phone: body.phone ?? '',
      parentPhone: body.parentPhone ?? '',
      address: body.address ?? '',
      birthdate: body.birthdate ?? '',
      school: body.school ?? '',
      teacher: body.teacher ?? '',
      notes: body.notes ?? '',
      attendanceRate: body.attendanceRate ?? '',
      baptism: body.baptism ?? '',
      gender: body.gender ?? '',
    };
    await appendRow(SHEET.STUDENTS, studentToRow(student));
    return NextResponse.json({ student }, { status: 201 });
  } catch (error) {
    logApiError('[api/students][POST]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
