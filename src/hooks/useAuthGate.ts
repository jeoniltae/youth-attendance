// 비밀번호 게이트 인증 훅 — role별로 sessionStorage 표시와 검증 대상 비밀번호를 분리한다.
//   admin    : /members(학생·교사 데이터 수정) · /teachers(교사 명단 열람)
//   session  : 공개 3화면(/, /history, /birthday)·사용 안내(/guide) — 교사 다수가 공유해서 아는 비밀번호
//   registry : /registry(학생 교적부) — 교역자·부장집사만 아는 별도 비밀번호
//
// registry를 session에서 떼어낸 이유: 교적부는 주소·생년월일·부모 연락처까지 한 화면에
// 모아 보여줘서, 교사 전체가 아는 비밀번호로 열어두기엔 범위가 넓다.
// 세 role은 서로 독립이다 — 관리자라고 교적부가 자동으로 열리지 않는다(의도된 동작).
//
// 실제 인증은 서버 쿠키 + 탭 열쇠가 한다(src/lib/auth.ts). sessionStorage 표시는 게이트를 띄울지만 정한다 —
// 데이터 API가 401을 주면 apiFetch가 표시를 지우고 이벤트를 보내 이 훅이 게이트를 다시 띄운다.

import { useState, useEffect, useCallback } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AUTH_EXPIRED_EVENT, ROLE_FLAG_KEY, apiFetch, getTabKey, type AuthRole } from "@/api/http";

export type { AuthRole };

// 교적부·관리자만 30분 동안 입력이 없으면 로그아웃한다. 교사용은 태블릿에 출석 화면을 계속 띄워 두므로 걸지 않는다
const IDLE_LOGOUT_MS = 30 * 60_000;
// 입력은 있는데 데이터 요청이 없을 때(긴 폼 작성 등) 서버 쿠키 30분 만료가 먼저 오지 않게, 입력이 있으면 1분에 한 번 갱신한다.
// 간격이 길면 마지막 입력보다 서버 갱신이 그만큼 앞서 있어, 화면의 30분보다 서버 쿠키가 먼저 끝난다
const REFRESH_MS = 60_000;
const ACTIVITY_EVENTS = ["pointerdown", "pointermove", "keydown", "wheel"] as const;

export function useAuthGate(role: AuthRole) {
  const storageKey = ROLE_FLAG_KEY[role];
  const queryClient = useQueryClient();
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [checked, setChecked] = useState(false);

  useEffect(() => {
    setIsAuthenticated(!!sessionStorage.getItem(storageKey));
    setChecked(true);

    // 서버가 401을 줘서 표시가 지워졌으면 게이트로 돌아가고, 받아 둔 명단도 비운다
    const onExpired = () => {
      if (sessionStorage.getItem(storageKey)) return;
      setIsAuthenticated(false);
      queryClient.clear();
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [storageKey, queryClient]);

  const login = useCallback(async (password: string): Promise<void> => {
    const res = await fetch("/api/auth", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ password, role, tab: getTabKey() }),
    });
    if (!res.ok) {
      const data = await res.json().catch(() => ({})) as { error?: string };
      throw new Error(data.error ?? "비밀번호가 올바르지 않습니다");
    }
    sessionStorage.setItem(storageKey, "1");
    setIsAuthenticated(true);
  }, [role, storageKey]);

  const logout = useCallback(() => {
    sessionStorage.removeItem(storageKey);
    setIsAuthenticated(false);
    queryClient.clear();
    void fetch(`/api/auth?role=${role}`, { method: "DELETE" }).catch(() => {});
  }, [role, storageKey, queryClient]);

  useEffect(() => {
    if (!isAuthenticated || role === "session") return;

    let lastActive = Date.now();
    let lastRefresh = Date.now();
    const onActivity = () => {
      lastActive = Date.now();
      if (lastActive - lastRefresh >= REFRESH_MS) {
        lastRefresh = lastActive;
        // 401이면 apiFetch가 표시를 지우고 게이트를 다시 띄운다
        void apiFetch(`/api/auth?role=${role}`).catch(() => {});
      }
    };
    for (const type of ACTIVITY_EVENTS) window.addEventListener(type, onActivity, { passive: true });
    // 1분마다 확인 — 실제 로그아웃은 30~31분 사이에 일어난다
    const timer = window.setInterval(() => {
      if (Date.now() - lastActive >= IDLE_LOGOUT_MS) logout();
    }, 60_000);

    return () => {
      for (const type of ACTIVITY_EVENTS) window.removeEventListener(type, onActivity);
      window.clearInterval(timer);
    };
  }, [isAuthenticated, role, logout]);

  return { isAuthenticated, checked, login, logout };
}
