// 비밀번호 연속 실패 차단 — 같은 IP가 같은 비밀번호 종류(role)를 15분 안에 10번 넘게 시도하면 15분 동안 막는다
// ponytail: 서버 메모리에만 센다. Vercel 인스턴스가 여러 개면 서로 횟수를 나눠 갖지 못한다(spec에서 수용).
// 정확히 막아야 하면 Upstash Redis 같은 공용 저장소로 옮긴다.
//
// - role별로 따로 센다: 교사용 로그인 성공이 관리자 실패 기록을 지우지 못하고,
//   관리자 비밀번호를 틀려도 같은 와이파이의 교사용 로그인은 막히지 않는다.
// - 비밀번호를 비교하기 "전에" 센다: 동시에 수백 번 보내도 11번째부터 막힌다. 맞으면 clearFailures로 지운다.

import type { NextRequest } from 'next/server';

const WINDOW_MS = 15 * 60_000;
const BLOCK_MS = 15 * 60_000;
const MAX_ATTEMPTS = 10;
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

/** 시도 한 번을 센다. 막혀 있거나 이번 시도로 한도를 넘으면 false — 비밀번호를 비교하지 말고 429로 답한다 */
export function tryAttempt(key: string, now = Date.now()): boolean {
  const entry = entries.get(key);
  if (entry && entry.blockedUntil > now) return false;
  if (!entry || now - entry.windowStart > WINDOW_MS) {
    entries.set(key, { count: 1, windowStart: now, blockedUntil: 0 });
  } else {
    entry.count += 1;
    if (entry.count > MAX_ATTEMPTS) {
      entry.blockedUntil = now + BLOCK_MS;
      return false;
    }
  }
  if (entries.size > MAX_ENTRIES) prune(now);
  return true;
}

export function clearFailures(key: string): void {
  entries.delete(key);
}

function prune(now: number): void {
  for (const [key, entry] of entries) {
    if (entry.blockedUntil <= now && now - entry.windowStart > WINDOW_MS) entries.delete(key);
  }
}
