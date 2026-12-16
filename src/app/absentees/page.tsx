"use client";
// 장결자 화면 — 총무팀이 장결자와 후보를 보고 지정·해제한다. 관리자(admin) 게이트 뒤에 있다

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft } from "lucide-react";
import { AbsenteeBoard } from "@/components/absentees/AbsenteeBoard";
import { AuthGateModal } from "@/components/common/AuthGateModal";
import { useAuthGate } from "@/hooks/useAuthGate";
import type { Session } from "@/types";

const SESSIONS: Session[] = ["오전", "오후"];

export default function AbsenteesPage() {
  const router = useRouter();
  const [session, setSession] = useState<Session>("오전");
  const { isAuthenticated, checked, login } = useAuthGate("admin");

  // sessionStorage 확인 전 — 빈 화면 flash 방지
  if (!checked) return null;

  return (
    <main className="mx-auto flex w-full max-w-[1368px] flex-col gap-5 px-4 py-6 sm:px-6 lg:px-8">
      {!isAuthenticated && (
        <AuthGateModal
          title="관리자 인증"
          description={"장결자 명단은\n관리자만 열람할 수 있습니다"}
          onLogin={login}
          onCancel={() => router.back()}
        />
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/members"
            aria-label="학생·교사 관리로 돌아가기"
            className="flex size-11 flex-none items-center justify-center rounded-full bg-ink text-paper hover:bg-ink/85"
          >
            <ArrowLeft className="size-4" />
          </Link>
          <h1 className="font-display text-[28px] font-bold whitespace-nowrap text-ink">장결자 관리</h1>
        </div>
        <div className="flex gap-1.5">
          {SESSIONS.map((s) => (
            <button
              key={s}
              type="button"
              aria-pressed={s === session}
              onClick={() => setSession(s)}
              className={`min-h-11 rounded-full border-[1.5px] px-5 text-sm font-semibold ${
                s === session ? "border-ink bg-ink text-paper" : "border-ink/25 text-ink/75 hover:border-ink/50"
              }`}
            >
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* ⚠️ 인증 전에는 마운트하지 않는다 — /members가 받아 둔 명단이 캐시에서 게이트 뒤에 그려지지 않게 한다.
          key로 세션마다 새로 만들어 열린 창이 반대 세션으로 넘어가지 않게 한다 */}
      {isAuthenticated ? <AbsenteeBoard key={session} session={session} /> : null}
    </main>
  );
}
