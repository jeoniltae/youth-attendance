import { apiFetch, throwIfPreviewYearMissing } from "@/api/http";
import type { Session, Teacher } from "@/types";

export type TeacherPayload = Omit<Teacher, "id">;

// 서버가 이유를 주면(예: 반 배정 헤더 없음 409) 그 문구를, 없으면 기본 문구를 쓴다
async function errorMessage(res: Response, fallback: string): Promise<string> {
  const data = await res.json().catch(() => null);
  return typeof data?.error === "string" ? data.error : fallback;
}

// year: /members?year= 미리보기(읽기 전용) — 없으면 올해
export async function getTeachers(session: Session, year?: number): Promise<{ teachers: Teacher[] }> {
  const res = await apiFetch(
    `/api/teachers?session=${encodeURIComponent(session)}${year === undefined ? "" : `&year=${year}`}`,
  );
  throwIfPreviewYearMissing(res, year);
  if (!res.ok) throw new Error("교사 명단을 불러오지 못했습니다");
  return res.json();
}

export async function createTeacher(body: TeacherPayload): Promise<{ teacher: Teacher }> {
  const res = await apiFetch("/api/teachers", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "교사 등록에 실패했습니다"));
  return res.json();
}

export async function updateTeacher(
  id: string,
  body: TeacherPayload,
): Promise<{ teacher: Teacher }> {
  const res = await apiFetch(`/api/teachers/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await errorMessage(res, "교사 정보 수정에 실패했습니다"));
  return res.json();
}

export async function deleteTeacher(id: string): Promise<void> {
  const res = await apiFetch(`/api/teachers/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("교사 삭제에 실패했습니다");
}
