import { apiFetch, throwIfPreviewYearMissing } from "@/api/http";
import type { Session, Student } from "@/types";

export type StudentPayload = Omit<Student, "id">;

export interface AbsencePayload {
  id: string;
  absent: boolean;
  /** 반이 없는 학생을 해제할 때 보낼 반 */
  class?: string;
}

export type SameNameAbsentee = Pick<Student, "session" | "grade" | "class">;

// 등록하려는 이름과 같은 장결자가 있음(409) — 다시 나온 학생을 새로 등록하는 실수를 막고, 동명이인이면 그대로 등록한다
export class SameNameError extends Error {
  readonly matches: SameNameAbsentee[];
  constructor(matches: SameNameAbsentee[]) {
    super("같은 이름의 장결자가 있습니다");
    this.name = "SameNameError";
    this.matches = matches;
  }
}

// year: /members?year= 미리보기(읽기 전용) — 없으면 올해
export async function getStudents(session: Session, year?: number): Promise<{ students: Student[] }> {
  const res = await apiFetch(
    `/api/students?session=${encodeURIComponent(session)}${year === undefined ? "" : `&year=${year}`}`,
  );
  throwIfPreviewYearMissing(res, year);
  if (!res.ok) throw new Error("학생 명단을 불러오지 못했습니다");
  return res.json();
}

export async function createStudent(
  body: StudentPayload & { allowSameName?: boolean },
): Promise<{ student: Student }> {
  const res = await apiFetch("/api/students", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (res.status === 409) {
    const { sameName } = (await res.json()) as { sameName: SameNameAbsentee[] };
    throw new SameNameError(sameName);
  }
  if (!res.ok) throw new Error("학생 등록에 실패했습니다");
  return res.json();
}

export async function updateStudent(
  id: string,
  body: StudentPayload,
): Promise<{ student: Student }> {
  const res = await apiFetch(`/api/students/${encodeURIComponent(id)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("학생 정보 수정에 실패했습니다");
  return res.json();
}

/** 장결 지정·해제 — 지정일은 서버가 정한다. 실패 이유(P1 머리글 없음 등)는 서버 문구를 그대로 보여 준다 */
export async function setStudentAbsence({ id, ...body }: AbsencePayload): Promise<void> {
  const res = await apiFetch(`/api/students/${encodeURIComponent(id)}/absence`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? "처리하지 못했습니다. 다시 시도해주세요.");
  }
}

export async function deleteStudent(id: string): Promise<void> {
  const res = await apiFetch(`/api/students/${encodeURIComponent(id)}`, {
    method: "DELETE",
  });
  if (!res.ok) throw new Error("학생 삭제에 실패했습니다");
}
