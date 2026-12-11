// 교적부 명단 조회 — 개발 서버 전용 /api/registry 호출 (학생 전체 필드 + 담임 표시용 교사)

import { apiFetch } from "@/api/http";
import type { RosterTeacher, Session, Student } from "@/types";

export interface RegistryResponse {
  students: Student[];
  teachers: RosterTeacher[];
}

export async function getRegistry(session: Session): Promise<RegistryResponse> {
  const res = await apiFetch(`/api/registry?session=${encodeURIComponent(session)}`);
  if (!res.ok) throw new Error("교적부 명단을 불러오지 못했습니다");
  return res.json();
}
