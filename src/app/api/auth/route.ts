import { createHash, timingSafeEqual } from 'node:crypto';
import { NextRequest, NextResponse } from 'next/server';
import {
  authSecret,
  clearAuthCookie,
  isAuthRole,
  isTabKey,
  issueAuthCookie,
  requireRole,
  type AuthRole,
} from '@/lib/auth';
import { clearFailures, clientIp, tryAttempt } from '@/lib/login-throttle';

// role별 비교 대상 환경변수
//   admin    : /members(데이터 수정) · /teachers(교사 명단)
//   session  : 공개 3화면(/, /history, /birthday)·사용 안내(/guide) — 교사 다수가 공유
//   registry : /registry(학생 교적부) — 교역자·부장집사 전용
// 비밀번호를 셋으로 나눠, 교사 다수가 아는 비밀번호와 데이터 수정 권한,
// 그리고 교적부 열람 권한이 서로 섞이지 않도록 한다.
// 로그인에 성공하면 role 쿠키를 심는다 — 데이터 API는 이 쿠키와 탭 열쇠 헤더로 확인한다(src/lib/auth.ts)
const ENV_VAR_BY_ROLE: Record<AuthRole, string> = {
  admin: 'ADMIN_PASSWORD',
  session: 'SESSION_PASSWORD',
  registry: 'REGISTRY_PASSWORD',
};

// 틀린 비밀번호는 일부러 1초 늦게 답한다 — 사람은 못 느끼고, 자동으로 수천 번 넣어 보는 프로그램은 느려진다
const FAILURE_DELAY_MS = 1000;

// 길이가 달라도 비교 시간이 같도록 해시끼리 비교한다
function samePassword(given: string, expected: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(expected));
}

export async function POST(request: NextRequest) {
  let body: { password?: unknown; role?: unknown; tab?: unknown };
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: '요청 본문을 읽을 수 없습니다' }, { status: 400 });
  }

  const { password, role = 'admin', tab } = body;
  if (typeof password !== 'string' || !password) {
    return NextResponse.json({ error: '비밀번호는 필수입니다' }, { status: 400 });
  }
  // `role in ENV_VAR_BY_ROLE`을 쓰면 안 된다 — in은 프로토타입 체인까지 뒤져서
  // role이 'constructor'·'toString' 같은 Object.prototype 멤버면 통과해버린다.
  if (!isAuthRole(role)) {
    return NextResponse.json({ error: 'role 값이 올바르지 않습니다' }, { status: 400 });
  }
  if (!isTabKey(tab)) {
    return NextResponse.json({ error: '탭 정보가 올바르지 않습니다' }, { status: 400 });
  }

  const envVarName = ENV_VAR_BY_ROLE[role];
  const expectedPassword = process.env[envVarName];
  const secret = authSecret();
  if (!expectedPassword || !secret) {
    console.error(
      `[api/auth] ${!expectedPassword ? envVarName : 'AUTH_SECRET'} 환경변수가 설정되지 않았습니다`,
    );
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }

  // 비교 전에 센다 — 동시에 몰아 보내도 한도를 넘는 시도는 비교 없이 막힌다(src/lib/login-throttle.ts)
  const throttleKey = `${role}:${clientIp(request)}`;
  if (!tryAttempt(throttleKey)) {
    return NextResponse.json(
      { error: '비밀번호를 여러 번 틀렸습니다. 15분 뒤에 다시 시도해주세요' },
      { status: 429 },
    );
  }

  if (!samePassword(password, expectedPassword)) {
    await new Promise((resolve) => setTimeout(resolve, FAILURE_DELAY_MS));
    return NextResponse.json({ error: '비밀번호가 올바르지 않습니다' }, { status: 401 });
  }

  clearFailures(throttleKey);
  await issueAuthCookie(secret, role, tab);
  return NextResponse.json({ ok: true });
}

// 로그인 유지 확인 — 교적부·관리자 화면이 입력이 있는 동안 30분 만료를 다시 채울 때 부른다
export async function GET(request: NextRequest) {
  const role = request.nextUrl.searchParams.get('role');
  if (!isAuthRole(role)) {
    return NextResponse.json({ error: 'role 값이 올바르지 않습니다' }, { status: 400 });
  }
  const denied = await requireRole(request, [role]);
  if (denied) return denied;
  return new NextResponse(null, { status: 204 });
}

// 로그아웃 — 그 role 쿠키를 지운다
export async function DELETE(request: NextRequest) {
  const role = request.nextUrl.searchParams.get('role');
  if (!isAuthRole(role)) {
    return NextResponse.json({ error: 'role 값이 올바르지 않습니다' }, { status: 400 });
  }
  await clearAuthCookie(role);
  return new NextResponse(null, { status: 204 });
}
