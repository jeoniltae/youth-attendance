// 데이터 API 서버 인증 — role별 서명 쿠키 + 탭 열쇠 헤더(X-Auth-Tab)가 둘 다 맞아야 통과한다
//
// 쿠키만 보면 탭을 닫아도 로그인이 남고, 새 탭 주소창에 /api/roster를 치면 쿠키가 실려 명단이 열린다.
// 그래서 로그인할 때 화면이 만든 탭 열쇠(sessionStorage)를 쿠키 안에 함께 서명해 두고,
// 요청마다 헤더로 같은 열쇠를 보내게 한다 — 탭을 닫으면 열쇠가 사라져 어느 화면이든 다시 로그인한다.

import { createHmac, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';

export type AuthRole = 'session' | 'registry' | 'admin';

export const AUTH_ROLES: readonly AuthRole[] = ['session', 'registry', 'admin'];
export const TAB_HEADER = 'x-auth-tab';

const MINUTE = 60_000;
// 교사용은 태블릿에 출석 화면을 띄워 두므로 미사용 만료 없이 로그인부터 12시간.
// 교적부·관리자는 30분 미사용이면 만료 — 인증된 요청마다 30분을 다시 채운다
const TTL_MS: Record<AuthRole, number> = {
  session: 12 * 60 * MINUTE,
  registry: 30 * MINUTE,
  admin: 30 * MINUTE,
};
const SLIDING: Record<AuthRole, boolean> = { session: false, registry: true, admin: true };

interface AuthPayload {
  r: AuthRole;
  t: string;
  e: number;
}

const cookieName = (role: AuthRole) => `auth_${role}`;

export function isAuthRole(value: unknown): value is AuthRole {
  return typeof value === 'string' && (AUTH_ROLES as readonly string[]).includes(value);
}

// 탭 열쇠는 화면이 crypto.getRandomValues로 만든 32자 16진수다(src/api/http.ts) — 형식만 확인해 쿠키에 이상한 값이 서명되지 않게 한다
export function isTabKey(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9-]{16,64}$/.test(value);
}

export function authSecret(): string | null {
  return process.env.AUTH_SECRET || null;
}

function hmac(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

function safeEqual(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

function sign(secret: string, payload: AuthPayload): string {
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return `${body}.${hmac(secret, body)}`;
}

function verify(secret: string, value: string | undefined): AuthPayload | null {
  if (!value) return null;
  const [body, mac] = value.split('.');
  if (!body || !mac || !safeEqual(mac, hmac(secret, body))) return null;
  try {
    const payload = JSON.parse(Buffer.from(body, 'base64url').toString()) as AuthPayload;
    return isAuthRole(payload.r) && typeof payload.t === 'string' && typeof payload.e === 'number'
      ? payload
      : null;
  } catch {
    return null;
  }
}

async function writeCookie(secret: string, role: AuthRole, tab: string): Promise<void> {
  const ttl = TTL_MS[role];
  (await cookies()).set(cookieName(role), sign(secret, { r: role, t: tab, e: Date.now() + ttl }), {
    httpOnly: true,
    sameSite: 'strict',
    path: '/',
    // 개발 서버는 http라 secure 쿠키가 저장되지 않는다 — 운영(https)에서만 켠다
    secure: process.env.NODE_ENV === 'production',
    maxAge: Math.floor(ttl / 1000),
  });
}

/** 로그인 성공 시 role 쿠키 발급 — 호출 전에 authSecret()이 있는지 확인한다 */
export async function issueAuthCookie(secret: string, role: AuthRole, tab: string): Promise<void> {
  await writeCookie(secret, role, tab);
}

export async function clearAuthCookie(role: AuthRole): Promise<void> {
  (await cookies()).delete(cookieName(role));
}

/**
 * 데이터 API 첫 줄에서 부른다. 통과하면 null, 아니면 그대로 돌려줄 응답.
 * `const denied = await requireRole(request, ['admin']); if (denied) return denied;`
 * 실패 응답의 X-Auth-Required 헤더로 화면이 어느 게이트를 다시 띄울지 안다.
 */
export async function requireRole(
  request: NextRequest,
  roles: readonly AuthRole[],
): Promise<NextResponse | null> {
  const secret = authSecret();
  if (!secret) {
    console.error('[auth] AUTH_SECRET 환경변수가 설정되지 않았습니다');
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }

  const tab = request.headers.get(TAB_HEADER);
  if (tab) {
    const store = await cookies();
    for (const role of roles) {
      const payload = verify(secret, store.get(cookieName(role))?.value);
      if (payload && payload.r === role && payload.e > Date.now() && safeEqual(payload.t, tab)) {
        if (SLIDING[role]) await writeCookie(secret, role, tab);
        return null;
      }
    }
  }

  return NextResponse.json(
    { error: '인증이 필요합니다' },
    { status: 401, headers: { 'X-Auth-Required': roles.join(',') } },
  );
}
