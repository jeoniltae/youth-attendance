// 비밀번호 연속 실패 차단 — 같은 IP가 15분 안에 10번 틀리면 15분 동안 막는다
// ponytail: 서버 메모리에만 센다. Vercel 인스턴스가 여러 개면 서로 횟수를 나눠 갖지 못한다(spec에서 수용).
// 정확히 막아야 하면 Upstash Redis 같은 공용 저장소로 옮긴다.

import type { NextRequest } from 'next/server';

const WINDOW_MS = 15 * 60_000;
const BLOCK_MS = 15 * 60_000;
const MAX_FAILURES = 10;
const MAX_ENTRIES = 1000;

interface Entry {
  count: number;
  windowStart: number;
  blockedUntil: number;
}

const entries = new Map<string, Entry>();

// Vercel이 x-forwarded-for 첫 값에 접속한 IP를 넣는다. 로컬 개발 서버에는 없을 수 있다
export function clientIp(request: NextRequest): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
}

export function isBlocked(ip: string, now = Date.now()): boolean {
  return (entries.get(ip)?.blockedUntil ?? 0) > now;
}

export function recordFailure(ip: string, now = Date.now()): void {
  const entry = entries.get(ip);
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    entries.set(ip, { count: 1, windowStart: now, blockedUntil: 0 });
  } else {
    entry.count += 1;
    if (entry.count >= MAX_FAILURES) entry.blockedUntil = now + BLOCK_MS;
  }
  if (entries.size > MAX_ENTRIES) prune(now);
}

export function clearFailures(ip: string): void {
  entries.delete(ip);
}

function prune(now: number): void {
  for (const [ip, entry] of entries) {
    if (entry.blockedUntil <= now && now - entry.windowStart > WINDOW_MS) entries.delete(ip);
  }
}
