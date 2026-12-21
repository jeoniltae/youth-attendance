import { NextRequest, NextResponse } from 'next/server';
import { readSheet, readHeaderRow, appendRow, sheetYearAvailable, SHEET } from '@/lib/sheets';
import { homeroomFromRow, normalizeHomeroom } from '@/lib/homeroom';
import { generateTeacherId } from '@/lib/member-id';
import { kstYear, parseYearParam } from '@/lib/sheet-year';
import type { Session, Teacher } from '@/types';
import { requireRole } from '@/lib/auth';
import { logApiError } from '@/lib/log';

const SESSIONS: Session[] = ['오전', '오후'];

function toTeacher(row: Record<string, string>): Teacher {
  return {
    id: row.ID,
    session: row.Session as Session,
    team: row.Team,
    name: row.Name,
    phone: row.Phone,
    address: row.Address,
    birthdate: row.Birthdate,
    notes: row.Notes,
    lunarBirthdate: row.Lunar === 'TRUE',
    ...homeroomFromRow(row),
  };
}

// 헤더 이름이 아니라 A열부터 순서대로 쓴다. withHomeroom이 false면 J·K를 건드리지 않는다
export function teacherToRow(teacher: Teacher, withHomeroom: boolean): string[] {
  const row = [
    teacher.id,
    teacher.session,
    teacher.team,
    teacher.name,
    teacher.phone,
    teacher.address,
    teacher.birthdate,
    teacher.notes,
    teacher.lunarBirthdate ? 'TRUE' : 'FALSE',
  ];
  // J·K열 — 실시트 헤더는 scripts/add-teacher-class-headers.mjs로 추가
  return withHomeroom ? [...row, teacher.homeroomClass, teacher.homeroomRole] : row;
}

// J·K 헤더가 Class·Role일 때만 반 배정을 쓴다 — 헤더 추가 전이거나 J·K가 다른 칸이면 덮어쓰지 않는다
export async function homeroomColumnsReady(): Promise<boolean> {
  const header = await readHeaderRow(SHEET.TEACHERS);
  return header[9] === 'Class' && header[10] === 'Role';
}

export const HOMEROOM_HEADER_MISSING =
  '시트에 Class·Role 헤더가 없어 반 배정을 저장할 수 없습니다 (scripts/add-teacher-class-headers.mjs 실행 필요)';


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
    const rows = await readSheet(SHEET.TEACHERS, { year: year ?? undefined });
    const teachers = rows.filter((r) => r.Session === session).map(toTeacher);
    return NextResponse.json({ teachers });
  } catch (error) {
    logApiError('[api/teachers][GET]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}

interface CreateTeacherBody {
  session: Session;
  team: string;
  name: string;
  phone: string;
  address: string;
  birthdate: string;
  notes: string;
  lunarBirthdate: boolean;
  homeroomClass: string;
  homeroomRole: string;
}

export async function POST(request: NextRequest) {
  const denied = await requireRole(request, ['admin']);
  if (denied) return denied;

  let body: Partial<CreateTeacherBody>;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '요청 본문을 읽을 수 없습니다' }, { status: 400 });
  }

  const { session, team, name } = body;
  if (!session || !team || !name) {
    return NextResponse.json({ error: '필수 항목이 누락되었습니다 (session, team, name)' }, { status: 400 });
  }
  if (!SESSIONS.includes(session)) {
    return NextResponse.json({ error: '세션 값이 올바르지 않습니다' }, { status: 400 });
  }
  const homeroom = normalizeHomeroom(team, body.homeroomClass, body.homeroomRole);
  if ('error' in homeroom) {
    return NextResponse.json({ error: homeroom.error }, { status: 400 });
  }

  try {
    const [allRows, homeroomReady] = await Promise.all([
      readSheet(SHEET.TEACHERS),
      homeroomColumnsReady(),
    ]);
    if (!homeroomReady && homeroom.homeroomClass) {
      return NextResponse.json({ error: HOMEROOM_HEADER_MISSING }, { status: 409 });
    }
    const id = generateTeacherId(kstYear(new Date()), allRows);
    const teacher: Teacher = {
      id,
      session,
      team,
      name,
      phone: body.phone ?? '',
      address: body.address ?? '',
      birthdate: body.birthdate ?? '',
      notes: body.notes ?? '',
      lunarBirthdate: body.lunarBirthdate ?? false,
      ...homeroom,
    };
    await appendRow(SHEET.TEACHERS, teacherToRow(teacher, homeroomReady));
    return NextResponse.json({ teacher }, { status: 201 });
  } catch (error) {
    logApiError('[api/teachers][POST]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
