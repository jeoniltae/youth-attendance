// 장결자 화면 집계 조회 — 이름·연락처 없이 ID별 숫자만 준다(학생 정보는 /api/students에서 읽어 합친다)

import { NextRequest, NextResponse } from 'next/server';
import { buildAbsenceOverview } from '@/lib/absence-overview';
import { requireRole } from '@/lib/auth';
import { getTodayInSeoul, toInputDateValue } from '@/lib/date';
import { logApiError } from '@/lib/log';
import { readSheets, SHEET } from '@/lib/sheets';
import type { Session } from '@/types';

const SESSIONS: Session[] = ['오전', '오후'];

export async function GET(request: NextRequest) {
  const denied = await requireRole(request, ['admin']);
  if (denied) return denied;

  const session = request.nextUrl.searchParams.get('session');
  if (!SESSIONS.includes(session as Session)) {
    return NextResponse.json({ error: '세션 값이 올바르지 않습니다' }, { status: 400 });
  }

  try {
    const [students, attendance] = await readSheets([SHEET.STUDENTS, SHEET.ATTENDANCE]);
    return NextResponse.json(
      buildAbsenceOverview(
        students.filter((r) => r.Session === session),
        attendance,
        toInputDateValue(getTodayInSeoul()),
      ),
    );
  } catch (error) {
    logApiError('[api/absences][GET]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
