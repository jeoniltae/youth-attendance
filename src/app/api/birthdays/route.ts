// 생일자 조회 — 세션별 학생/교사 반환 (월 필터링/그룹핑은 클라이언트의 groupBirthdaysByMonth가 담당)
// 이름·학년·반과 생일 월·일(MM-DD)만 내려준다 — 생년·연락처·주소는 이 화면에 필요 없다

import { NextRequest, NextResponse } from 'next/server';
import { readSheet, SHEET } from '@/lib/sheets';
import { absentSinceOf } from '@/lib/absence';
import { toBirthdayStudent, toBirthdayTeacher } from '@/lib/member-rows';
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

    // 지금 장결인 학생은 뺀다 — 해제하면 다시 나온다
    const students = studentRows
      .filter((r) => r.Session === session && !absentSinceOf(r))
      .map(toBirthdayStudent);
    const teachers = teacherRows.filter((r) => r.Session === session).map(toBirthdayTeacher);

    return NextResponse.json({ students, teachers });
  } catch (error) {
    logApiError('[api/birthdays]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
