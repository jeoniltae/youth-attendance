// 교적부 명단 조회 — 학생 전체 필드(연락처·주소·생년월일 포함) + 담임 표시용 교사. 개발 서버 전용(page.local.tsx와 같은 방식)
// 출석체크용 /api/roster는 개인정보를 빼고 내려주므로 교적부는 이 API로 따로 받는다(캐시 키도 ["registry", session]로 분리)

import { NextRequest, NextResponse } from 'next/server';
import { readSheet, SHEET } from '@/lib/sheets';
import { toFullStudent, toRosterTeacher } from '@/lib/member-rows';
import type { Session } from '@/types';
import { requireRole } from '@/lib/auth';
import { logApiError } from '@/lib/log';

const SESSIONS: Session[] = ['오전', '오후'];

export async function GET(request: NextRequest) {
  const denied = await requireRole(request, ['registry']);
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

    const students = studentRows.filter((r) => r.Session === session).map(toFullStudent);
    const teachers = teacherRows.filter((r) => r.Session === session).map(toRosterTeacher);

    return NextResponse.json({ students, teachers });
  } catch (error) {
    logApiError('[api/registry]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
