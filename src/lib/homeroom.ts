// 교사 반 배정(담임·부담임) 규칙 — 팀→학년, 시트 행 읽기, 저장 전 검증·정리

import type { HomeroomRole, RosterTeacher } from "@/types";

export const HOMEROOM_ROLES = ["담임", "부담임"] as const;

type Homeroom = { homeroomClass: string; homeroomRole: HomeroomRole };

const EMPTY: Homeroom = { homeroomClass: "", homeroomRole: "" };

function isRole(value: unknown): value is (typeof HOMEROOM_ROLES)[number] {
  return (HOMEROOM_ROLES as readonly unknown[]).includes(value);
}

/** `1학년교사` → "1". 학년교사 팀이 아니면 null */
export function gradeOfTeam(team: string): string | null {
  return /^([123])학년교사$/.exec(team)?.[1] ?? null;
}

const byName = (a: string, b: string) => a.localeCompare(b, "ko");

// 메인·/members는 필수 필드가 다 있는 교사만 쓴다(group-members의 completeTeachers) — 교적부·팝업도 같은 기준으로 맞춘다
const isComplete = (t: RosterTeacher) => Boolean(t.id && t.name && t.team);

/**
 * 학년·반에 배정된 교사 이름(역할별, 가나다순). ID·이름·팀이 빈 교사는 뺀다.
 * 학생 Class는 시트 값 그대로라 공백이 섞일 수 있어 양쪽을 trim해 비교한다.
 * 헤더 추가 전 응답·가짜 데이터에는 반 배정 필드가 없을 수 있어 ?? ""로 읽는다
 */
export function homeroomOf(
  teachers: RosterTeacher[],
  grade: string,
  cls: string | undefined,
): { head: string[]; sub: string[] } {
  const target = (cls ?? "").trim();
  if (!target) return { head: [], sub: [] };
  const names = (role: string) =>
    teachers
      .filter(
        (t) =>
          isComplete(t) &&
          gradeOfTeam(t.team) === grade &&
          (t.homeroomClass ?? "").trim() === target &&
          (t.homeroomRole ?? "") === role,
      )
      .map((t) => t.name)
      .sort(byName);
  return { head: names("담임"), sub: names("부담임") };
}

/** 새친구 담당 — `새친구반` 팀 교사 이름(가나다순) */
export function newFamilyTeachersOf(teachers: RosterTeacher[]): string[] {
  return teachers
    .filter((t) => isComplete(t) && t.team === "새친구반")
    .map((t) => t.name)
    .sort(byName);
}

/** 학년 반 표시 문구 — `담임 A · 부담임 B`, 부담임이 없으면 `담임 A`, 둘 다 없으면 `미배정` */
export function homeroomLabel({ head, sub }: { head: string[]; sub: string[] }): string {
  const parts = [...head.map((n) => `담임 ${n}`), ...sub.map((n) => `부담임 ${n}`)];
  return parts.length > 0 ? parts.join(" · ") : "미배정";
}

/** 새친구 담당 표시 문구 — `A`(여럿이면 `A · B`), 없으면 `미배정` */
export function newFamilyLabel(names: string[]): string {
  return names.length > 0 ? names.join(" · ") : "미배정";
}

/** 시트 행 → 반 배정. 칸이 없거나(헤더 추가 전) 값이 허용 밖이면 빈 값 */
export function homeroomFromRow(row: Record<string, string>): Homeroom {
  const homeroomClass = (row.Class ?? "").trim();
  const role = (row.Role ?? "").trim();
  if (!homeroomClass || !isRole(role)) return EMPTY;
  return { homeroomClass, homeroomRole: role };
}

/**
 * 저장 요청 값 → 시트에 쓸 반 배정. 학년교사 팀이 아니거나 반이 비면 둘 다 비운다(이때는 역할 값을 따지지 않는다).
 * 반 번호가 1~2자리 숫자가 아니거나, 역할이 허용 밖이거나 비면 error
 */
export function normalizeHomeroom(
  team: string,
  homeroomClass: unknown,
  homeroomRole: unknown,
): Homeroom | { error: string } {
  const cls = typeof homeroomClass === "string" ? homeroomClass.trim() : "";
  if (!gradeOfTeam(team) || !cls) return EMPTY;
  // Students.Class와 같은 형식 — 데이터 API에 서버 인증이 없어 아무 문자열이나 시트에 쓰이지 않게 막는다
  if (!/^\d{1,2}$/.test(cls)) return { error: "담당 반 값이 올바르지 않습니다" };
  const role = homeroomRole ?? "";
  if (role === "") return { error: "담당 반을 고르면 역할도 골라야 합니다" };
  if (!isRole(role)) return { error: "역할 값이 올바르지 않습니다" };
  return { homeroomClass: cls, homeroomRole: role };
}
