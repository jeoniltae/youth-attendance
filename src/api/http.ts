// 데이터 API 공용 fetch — 탭 열쇠 헤더를 붙이고, 401이면 해당 게이트 표시를 지워 화면이 다시 비밀번호를 묻게 한다
//
// 탭 열쇠는 sessionStorage에 있어 탭을 닫으면 사라진다. 서버는 로그인 때 쿠키에 같이 서명해 둔 열쇠와
// 이 헤더가 맞아야 데이터를 준다(src/lib/auth.ts) — 그래서 새 탭 주소창으로 API를 열어도 401이다.

export type AuthRole = "session" | "registry" | "admin";

/** 게이트 통과 표시(sessionStorage 키) — 값은 의미 없는 "1", 실제 인증은 서버 쿠키가 한다 */
export const ROLE_FLAG_KEY: Record<AuthRole, string> = {
  admin: "admin_token",
  session: "session_token",
  registry: "registry_token",
};

/** apiFetch가 401을 받아 표시를 지웠을 때 보내는 이벤트 — useAuthGate가 듣고 게이트를 다시 띄운다 */
export const AUTH_EXPIRED_EVENT = "auth:expired";

const TAB_KEY = "auth_tab";

/** /members?year= 미리보기 연도의 시트가 없거나(404) 연도 값이 틀림(400) — 재시도하지 않고 안내 문구를 보인다 */
export class PreviewYearError extends Error {
  constructor(year: number) {
    super(`${year}년 명단이 아직 준비되지 않았습니다`);
    this.name = "PreviewYearError";
  }
}

/** 미리보기 요청의 4xx(연도 문제)를 PreviewYearError로 — year가 없으면 아무것도 하지 않는다 */
export function throwIfPreviewYearMissing(res: Response, year: number | undefined): void {
  if (year !== undefined && (res.status === 404 || res.status === 400)) throw new PreviewYearError(year);
}

function isAuthRole(value: string): value is AuthRole {
  return Object.prototype.hasOwnProperty.call(ROLE_FLAG_KEY, value);
}

// crypto.randomUUID는 https·localhost에서만 있다 — 같은 망의 IP(http)로 개발 서버를 열어도 되도록 getRandomValues를 쓴다
export function getTabKey(): string {
  let key = sessionStorage.getItem(TAB_KEY);
  if (!key) {
    const bytes = crypto.getRandomValues(new Uint8Array(16));
    key = Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
    sessionStorage.setItem(TAB_KEY, key);
  }
  return key;
}

export async function apiFetch(input: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("X-Auth-Tab", getTabKey());
  const res = await fetch(input, { ...init, headers });

  if (res.status === 401) {
    const roles = (res.headers.get("X-Auth-Required") ?? "").split(",").filter(isAuthRole);
    if (roles.length > 0) {
      for (const role of roles) sessionStorage.removeItem(ROLE_FLAG_KEY[role]);
      window.dispatchEvent(new Event(AUTH_EXPIRED_EVENT));
    }
  }
  return res;
}
