import { NextRequest, NextResponse } from 'next/server';
import { findRowNumber, readSheet, retireRowsWhere, updateRow, deleteRowsWhere, SHEET } from '@/lib/sheets';
import { studentToRow } from '@/app/api/students/route';
import type { Session, Student } from '@/types';
import { requireRole } from '@/lib/auth';
import { logApiError } from '@/lib/log';

const SESSIONS: Session[] = ['오전', '오후'];

export async function PUT(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireRole(request, ['admin']);
  if (denied) return denied;

  const { id } = await params;

  let body: Partial<Student>;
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
    const rowNumber = await findRowNumber(SHEET.STUDENTS, (r) => r.ID === id);
    if (rowNumber === null) {
      return NextResponse.json({ error: '학생을 찾을 수 없습니다' }, { status: 404 });
    }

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
    await updateRow(SHEET.STUDENTS, rowNumber, studentToRow(student));
    return NextResponse.json({ student });
  } catch (error) {
    logApiError('[api/students/[id]][PUT]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const denied = await requireRole(request, ['admin']);
  if (denied) return denied;

  const { id } = await params;

  try {
    const rowNumber = await findRowNumber(SHEET.STUDENTS, (r) => r.ID === id);
    if (rowNumber === null) {
      return NextResponse.json({ error: '학생을 찾을 수 없습니다' }, { status: 404 });
    }

    // 삭제된 학생의 출석·말씀노트 기록도 정리 — 남겨두면 ID가 재사용될 때 새 학생이
    // 옛 기록을 물려받아 출석률과 시상 횟수가 잘못 계산된다.
    // 학생 행을 마지막에 지워, 중간에 실패해도 다시 시도할 수 있게 한다(먼저 지우면 재시도가 404)
    const isMine = (r: Record<string, string>) => r.StudentID === id;
    await deleteRowsWhere(SHEET.ATTENDANCE, isMine);
    await retireRowsWhere(SHEET.SERMON_NOTES, await readSheet(SHEET.SERMON_NOTES), isMine);
    await deleteRowsWhere(SHEET.STUDENTS, (r) => r.ID === id);
    return NextResponse.json({ ok: true });
  } catch (error) {
    logApiError('[api/students/[id]][DELETE]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
