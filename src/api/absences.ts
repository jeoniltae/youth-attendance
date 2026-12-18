// 장결자 화면 집계 조회와 여러 명 장결 지정·해제 — Route Handler 호출

import { apiFetch } from "@/api/http";
import type { AbsenceOverview } from "@/lib/absence-overview";
import type { Session } from "@/types";

export async function getAbsences(session: Session): Promise<AbsenceOverview> {
  const res = await apiFetch(`/api/absences?session=${encodeURIComponent(session)}`);
  if (!res.ok) throw new Error("장결자 집계를 불러오지 못했습니다");
  return res.json();
}

export interface BulkAbsenceResult {
  updated: string[];
  /** 반을 골라야 해서 해제하지 않은 학생 */
  skipped: string[];
  /** 그사이 지워진 학생 */
  notFound: string[];
}

/** 여러 명 장결 지정·해제 — 실패 이유(P1 머리글 없음 등)는 서버 문구를 그대로 보여 준다 */
export async function setAbsenceMany(body: { ids: string[]; absent: boolean }): Promise<BulkAbsenceResult> {
  const res = await apiFetch("/api/absences", {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? "처리하지 못했습니다. 다시 시도해주세요.");
  }
  return res.json();
}
