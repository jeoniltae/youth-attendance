// 세션별 학생/교사 명단 조회 — 출석체크/출석현황 화면 공용 (월 필터링 없음)
// 태블릿에서 학생들이 직접 만지는 화면용이라 이름·학년·반·팀·담임 배정만 내려준다(연락처·주소·생년월일 없음)

import { NextRequest, NextResponse } from 'next/server';
import { readSheet, SHEET } from '@/lib/sheets';
import { toRosterStudent, toRosterTeacher } from '@/lib/member-rows';
import type { Session } from '@/types';
import { requireRole } from '@/lib/auth';
import { logApiError } from '@/lib/log';

const SESSIONS: Session[] = ['오전', '오후'];

export async function GET(request: NextRequest) {
  const denied = await requireRole(request, ['session']);
  if (denied) return denied;

  const session = request.nextUrl.searchParams.get('session');

  if (!session) {
    return NextResponse.json({ error: '세션은 필수입니다' }, { status: 400 });
  }
  if (!SESSIONS.includes(session as Session)) {
    return NextResponse.json({ error: '세션 값이 올바르지 않습니다' }, { status: 400 });
  }

  try {
    const [studentRows, teacherRows] = await Promise.all([
      readSheet(SHEET.STUDENTS),
      readSheet(SHEET.TEACHERS),
    ]);

    const students = studentRows.filter((r) => r.Session === session).map(toRosterStudent);
    const teachers = teacherRows.filter((r) => r.Session === session).map(toRosterTeacher);

    return NextResponse.json({ students, teachers });
  } catch (error) {
    logApiError('[api/roster]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
