// 장결자 화면 집계 조회 — Route Handler 호출

import { apiFetch } from "@/api/http";
import type { AbsenceOverview } from "@/lib/absence-overview";
import type { Session } from "@/types";

export async function getAbsences(session: Session): Promise<AbsenceOverview> {
  const res = await apiFetch(`/api/absences?session=${encodeURIComponent(session)}`);
  if (!res.ok) throw new Error("장결자 집계를 불러오지 못했습니다");
  return res.json();
}
