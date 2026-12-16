// 장결 지정·해제 — Students 행의 장결지정일 칸(해제하며 반을 정하면 Class 칸도)만 고친다

import { NextRequest, NextResponse } from 'next/server';
import { readHeaderRow, readSheet, updateCells, SHEET } from '@/lib/sheets';
import { ABSENT_SINCE_HEADER, absentSinceOf, needsClass } from '@/lib/absence';
import { mostRecentServiceDate, toInputDateValue } from '@/lib/date';
import { requireRole } from '@/lib/auth';
import { logApiError } from '@/lib/log';

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireRole(request, ['admin']);
  if (denied) return denied;

  const { id } = await params;

  let body: { absent?: unknown; class?: unknown } | null;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '요청 본문을 읽을 수 없습니다' }, { status: 400 });
  }
  const absent = body?.absent;
  if (typeof absent !== 'boolean') {
    return NextResponse.json({ error: '장결 여부(absent)가 필요합니다' }, { status: 400 });
  }
  const newClass = typeof body?.class === 'string' ? body.class.trim() : '';

  try {
    const [rows, header] = await Promise.all([
      readSheet(SHEET.STUDENTS),
      readHeaderRow(SHEET.STUDENTS),
    ]);
    const index = rows.findIndex((r) => r.ID === id);
    if (index === -1) {
      return NextResponse.json({ error: '학생을 찾을 수 없습니다' }, { status: 404 });
    }
    const row = rows[index];
    // 행에도 있는지 본다 — 머리글에 공백이 섞이면 써도 다시 읽지 못한다
    if (!header.includes(ABSENT_SINCE_HEADER) || !(ABSENT_SINCE_HEADER in row)) {
      return NextResponse.json(
        { error: `Students 시트 P1 칸에 '${ABSENT_SINCE_HEADER}' 머리글을 먼저 추가해 주세요` },
        { status: 409 },
      );
    }

    const rowNumber = index + 2; // +2: 헤더(1) + 0-based → 1-based

    if (absent) {
      // 이미 장결이면 원래 지정일을 지킨다 — 두 번 눌러도 지난 출석률이 바뀌지 않는다
      const current = absentSinceOf(row);
      const absentSince = current || toInputDateValue(mostRecentServiceDate());
      if (!current) {
        await updateCells(SHEET.STUDENTS, rowNumber, header, { [ABSENT_SINCE_HEADER]: absentSince });
      }
      return NextResponse.json({ absentSince, class: row.Class });
    }

    const classMissing = needsClass(row.Grade, row.Class);
    if (classMissing && !newClass) {
      return NextResponse.json({ error: '반을 먼저 골라 주세요' }, { status: 400 });
    }
    await updateCells(SHEET.STUDENTS, rowNumber, header, {
      [ABSENT_SINCE_HEADER]: '',
      ...(classMissing ? { Class: newClass } : {}),
    });
    return NextResponse.json({ absentSince: '', class: classMissing ? newClass : row.Class });
  } catch (error) {
    logApiError('[api/students/[id]/absence][PUT]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
