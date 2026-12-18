// 장결자 화면 집계 조회(GET) — 이름·연락처 없이 ID별 숫자만 준다(학생 정보는 /api/students에서 읽어 합친다).
// 여러 명 장결 지정·해제(PUT) — 바꿀 칸을 모아 시트 쓰기 요청 한 번으로 쓴다

import { NextRequest, NextResponse } from 'next/server';
import { ABSENT_SINCE_HEADER, absentSinceOf, needsClass } from '@/lib/absence';
import { buildAbsenceOverview } from '@/lib/absence-overview';
import { requireRole } from '@/lib/auth';
import { getTodayInSeoul, mostRecentServiceDate, toInputDateValue } from '@/lib/date';
import { logApiError } from '@/lib/log';
import { readHeaderRow, readSheet, readSheets, updateRowsCells, SHEET } from '@/lib/sheets';
import type { Session } from '@/types';

const SESSIONS: Session[] = ['오전', '오후'];
/** 한 번에 받는 최대 인원 — 한 세션 학생 수보다 넉넉하다 */
const MAX_IDS = 500;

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

/**
 * 본문 { ids, absent }. 응답 { updated, skipped, notFound } (id 목록).
 * 이미 장결인 학생은 지정일을 지키고, 반이 없는 1~3학년은 해제하지 않고 skipped로 돌려준다(반은 한 명씩 고른다)
 */
export async function PUT(request: NextRequest) {
  const denied = await requireRole(request, ['admin']);
  if (denied) return denied;

  let body: { ids?: unknown; absent?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '요청 본문을 읽을 수 없습니다' }, { status: 400 });
  }
  const { ids, absent } = body ?? {};
  if (
    typeof absent !== 'boolean' ||
    !Array.isArray(ids) ||
    ids.length === 0 ||
    ids.length > MAX_IDS ||
    !ids.every((id) => typeof id === 'string' && id !== '')
  ) {
    return NextResponse.json({ error: `학생 ID 목록(1~${MAX_IDS}명)과 장결 여부가 필요합니다` }, { status: 400 });
  }

  try {
    const [rows, header] = await Promise.all([readSheet(SHEET.STUDENTS), readHeaderRow(SHEET.STUDENTS)]);
    // 행에도 있는지 본다 — 머리글에 공백이 섞이면 써도 다시 읽지 못한다
    if (!header.includes(ABSENT_SINCE_HEADER) || (rows.length > 0 && !(ABSENT_SINCE_HEADER in rows[0]))) {
      return NextResponse.json(
        { error: `Students 시트 P1 칸에 '${ABSENT_SINCE_HEADER}' 머리글을 먼저 추가해 주세요` },
        { status: 409 },
      );
    }

    const rowIndex = new Map(rows.map((r, i) => [r.ID, i]));
    const date = toInputDateValue(mostRecentServiceDate());
    const updated: string[] = [];
    const skipped: string[] = [];
    const notFound: string[] = [];
    const changes: { rowNumber: number; values: Record<string, string> }[] = [];
    for (const id of new Set(ids as string[])) {
      const index = rowIndex.get(id);
      if (index === undefined) {
        notFound.push(id);
        continue;
      }
      const row = rows[index];
      // 지정은 지정일이 없을 때만, 해제는 칸에 무엇이든 있을 때만 쓴다
      const needsWrite = absent ? !absentSinceOf(row) : row[ABSENT_SINCE_HEADER] !== '';
      if (needsWrite && !absent && needsClass(row.Grade, row.Class)) {
        skipped.push(id);
        continue;
      }
      updated.push(id);
      if (needsWrite) {
        changes.push({ rowNumber: index + 2, values: { [ABSENT_SINCE_HEADER]: absent ? date : '' } });
      }
    }
    if (changes.length > 0) await updateRowsCells(SHEET.STUDENTS, header, changes);
    return NextResponse.json({ updated, skipped, notFound });
  } catch (error) {
    logApiError('[api/absences][PUT]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
