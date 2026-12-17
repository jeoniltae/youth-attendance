// 학생 추가/수정 폼 모달 — 학생 관리(/members)와 장결자 화면(/absentees)이 함께 쓴다

import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Loader2, TriangleAlert } from "lucide-react";
import { Skeleton } from "@/components/common/Skeleton";
import { LoadingOverlay } from "@/components/common/LoadingOverlay";
import { PhoneInput } from "@/components/common/PhoneInput";
import { formatDateLabel, parseInputDate, serviceDatesThisYear } from "@/lib/date";
import { AbsenceDialog } from "@/components/absentees/AbsenceDialog";
import { toggleAttendance } from "@/api/attendance";
import { getMemberStats } from "@/api/stats";
import { SameNameError, type AbsencePayload, type SameNameAbsentee } from "@/api/students";
import {
  homeroomLabel,
  homeroomOf,
  newFamilyLabel,
  newFamilyTeachersOf,
} from "@/lib/homeroom";
import { cn } from "@/lib/utils";
import type { Session, Student, Teacher } from "@/types";

export type StudentDraft = Omit<Student, "id" | "attendanceRate">;

interface StudentFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  session: Session;
  /** null이면 신규 등록, 값이 있으면 수정 모드 */
  student: Student | null;
  /** 신규 등록 시 미리 채워둘 학년 (예: 새친구 등록 버튼에서 "새친구" 고정) */
  defaultGrade?: string;
  /** 페이지 세션의 교사 목록 — "담당 교사" 표시용(반 배정·새친구반 팀) */
  teachers: Teacher[];
  /** 학년 → 지금 학생이 있는 반 번호 — 반 없는 장결자를 해제할 때 고른다 */
  classOptions: Record<string, string[]>;
  /** allowSameName: 같은 이름의 장결자가 있다는 안내를 보고도 등록하는지 */
  onSave: (draft: StudentDraft, allowSameName: boolean) => Promise<void>;
  onDelete?: (id: string) => Promise<void>;
  onSetAbsence: (payload: AbsencePayload) => Promise<unknown>;
}

const GRADE_OPTIONS = ["1", "2", "3", "새친구"];
// 세례 구분 — 교회에서 쓰는 순서 그대로 둔다(가나다/빈도순으로 바꾸지 말 것).
// 시트의 `세례` 컬럼은 자유 문자열이라 이 목록 밖의 값도 들어 있다 — 아래 select 주석 참고.
const BAPTISM_OPTIONS = ["미세례", "유아세례", "입교", "학습", "세례"];
const GENDER_OPTIONS = ["남", "여"];

function emptyDraft(session: Session, grade: string): StudentDraft {
  return {
    session,
    grade,
    class: grade === "새친구" ? "" : "1",
    name: "",
    phone: "",
    parentPhone: "",
    address: "",
    birthdate: "",
    school: "",
    teacher: "",
    notes: "",
    baptism: "미세례",
    gender: "남",
  };
}

function StatCard({ label, count, total }: { label: string; count: number; total: number }) {
  const rate = total === 0 ? 0 : Math.min(100, Math.round((count / total) * 100));
  return (
    <div className="rounded-xl bg-blue-50 p-3">
      <p className="text-xs text-ink/50">{label}</p>
      <p className="font-display text-3xl font-bold text-blue-500">{rate}%</p>
      <p className="mt-0.5 text-xs text-ink/50">{count}회 / {total}회</p>
      <div className="mt-2 h-1.5 rounded-full bg-blue-100">
        <div className="h-full rounded-full bg-blue-400" style={{ width: `${rate}%` }} />
      </div>
    </div>
  );
}

function Field({
  label,
  required,
  children,
}: {
  label: string;
  required?: boolean;
  children: React.ReactNode;
}) {
  return (
    <label className="flex flex-col gap-1">
      <span className="text-xs font-semibold text-ink/50">
        {label}
        {required && <span className="ml-0.5 text-red-500">*</span>}
      </span>
      {children}
    </label>
  );
}

const inputClass =
  "rounded-lg border border-ink/15 bg-paper px-3 py-1.5 text-sm text-ink outline-none focus:border-ink/40";

export function StudentForm({
  open,
  onOpenChange,
  session,
  student,
  defaultGrade,
  teachers,
  classOptions,
  onSave,
  onDelete,
  onSetAbsence,
}: StudentFormProps) {
  const queryClient = useQueryClient();
  const [draft, setDraft] = useState<StudentDraft>(() =>
    student
      ? { ...student }
      : emptyDraft(session, defaultGrade ?? "1"),
  );
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [sameName, setSameName] = useState<SameNameAbsentee[]>([]);
  const [absenceOpen, setAbsenceOpen] = useState(false);
  // 지정·해제하면 팝업이 닫히므로, 저장하지 않은 수정이 있으면 먼저 저장하게 한다
  const hasUnsaved =
    !!student && (Object.keys(draft) as (keyof StudentDraft)[]).some((key) => draft[key] !== student[key]);
  // 새해 시트의 장결자는 반이 비어 있다 — 비고만 고쳐도 저장되게 반을 요구하지 않는다
  const classRequired = draft.grade !== "새친구" && !student?.absentSince;
  // teachers는 페이지 세션 것뿐이라, 팝업에서 소속을 바꾸면 그 세션의 배정을 알 수 없다 — 틀린 이름 대신 안내만
  const teacherLabel =
    draft.session !== session
      ? "저장 후 확인"
      : draft.grade === "새친구"
        ? newFamilyLabel(newFamilyTeachersOf(teachers))
        : homeroomLabel(homeroomOf(teachers, draft.grade, draft.class));
  // 올해 예배일(일요일·12/25) 목록 — 최신이 맨 앞, 미래·작년 미포함
  const serviceDates = useMemo(() => serviceDatesThisYear(), []);
  const [attendDate, setAttendDate] = useState(() => serviceDates[0] ?? "");
  const [attendStatus, setAttendStatus] = useState<
    "idle" | "adding" | "added" | "cancelling" | "cancelled"
  >("idle");
  const [attendMessage, setAttendMessage] = useState<string | null>(null);

  // 실제 Attendance 기록 기반 개인 출석 통계 (수정 모드에서만 조회)
  const { data: memberStats, refetch: refetchStats } = useQuery({
    queryKey: ["member-stats", student?.id, student?.session],
    queryFn: () => getMemberStats(student!.id, student!.session),
    enabled: open && !!student,
    staleTime: 60_000,
  });

  useEffect(() => {
    if (open) {
      setDraft(student ? { ...student } : emptyDraft(session, defaultGrade ?? "1"));
      setConfirmDelete(false);
      setIsSaving(false);
      setSameName([]);
      setAbsenceOpen(false);
      setAttendDate(serviceDates[0] ?? "");
      setAttendStatus("idle");
      setAttendMessage(null);
    }
  }, [open, student, session, defaultGrade, serviceDates]);

  function update<K extends keyof StudentDraft>(key: K, value: StudentDraft[K]) {
    setDraft((prev) => ({ ...prev, [key]: value }));
    if (key === "name") setSameName([]);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    await save(false);
  }

  async function save(allowSameName: boolean) {
    if (!draft.name.trim() || isSaving) return;
    setIsSaving(true);
    try {
      await onSave(draft, allowSameName);
      onOpenChange(false);
    } catch (error) {
      if (error instanceof SameNameError) setSameName(error.matches);
    } finally {
      setIsSaving(false);
    }
  }

  function attendPayload() {
    return {
      date: attendDate,
      // 출석 판정은 세션 무관(하루 1회)이며, 기록되는 세션 값은 저장된 소속을 따른다
      session: student!.session,
      grade: student!.grade,
      class: student!.class,
      studentId: student!.id,
      name: student!.name,
      type: "student" as const,
    };
  }

  // 출석을 고치면 장결자 화면의 "다시 출석한 학생"과 출석 화면들도 새로 받는다
  async function refreshAttendance() {
    for (const key of ["absences", "attendance", "attendance-range"]) {
      void queryClient.invalidateQueries({ queryKey: [key] });
    }
    await refetchStats();
  }

  async function handleAddAttend() {
    if (attendStatus !== "idle" || !student) return;
    setAttendMessage(null);
    setAttendStatus("adding");
    try {
      const res = await toggleAttendance(attendPayload());
      // 토글은 상태 반전 — '결석'이 오면 이미 출석이던 걸 지운 것이므로 원복하고 안내
      if (res.status === "결석") {
        await toggleAttendance(attendPayload());
        setAttendMessage("이미 출석 처리되어 있습니다.");
        setAttendStatus("idle");
        return;
      }
    } catch {
      setAttendMessage("처리 중 오류가 발생했습니다. 다시 시도해주세요.");
      setAttendStatus("idle");
      return;
    }
    await refreshAttendance();
    setAttendStatus("added");
    setTimeout(() => setAttendStatus("idle"), 1500);
  }

  async function handleCancelAttend() {
    if (attendStatus !== "idle" || !student) return;
    setAttendMessage(null);
    setAttendStatus("cancelling");
    try {
      const res = await toggleAttendance(attendPayload());
      // '출석'이 오면 원래 기록이 없어 새로 추가된 것 → 원복하고 안내 (0회에서 -1 방지)
      if (res.status === "출석") {
        await toggleAttendance(attendPayload());
        setAttendMessage("취소할 출석 기록이 없습니다.");
        setAttendStatus("idle");
        return;
      }
    } catch {
      setAttendMessage("처리 중 오류가 발생했습니다. 다시 시도해주세요.");
      setAttendStatus("idle");
      return;
    }
    await refreshAttendance();
    setAttendStatus("cancelled");
    setTimeout(() => setAttendStatus("idle"), 1500);
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange} disablePointerDismissal>
      {/* 모바일: 모달 자체는 스크롤하지 않고(overflow-hidden) 폼만 스크롤 → 헤더가 스크롤 영역
          밖에 있어 내용과 겹칠 수 없다. sm+: 기존처럼 모달 전체가 함께 스크롤 */}
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden rounded-2xl border-[1.5px] border-ink/15 bg-paper p-0 ring-0 sm:max-w-2xl sm:overflow-y-auto sm:p-5">
        <DialogHeader className="shrink-0 border-b border-ink/10 px-5 pb-3 pt-5 sm:border-0 sm:p-0">
          <DialogTitle className="font-display text-lg font-bold text-ink">
            {student ? "학생 정보 수정" : "학생 등록"}
          </DialogTitle>
        </DialogHeader>

        <form
          onSubmit={handleSubmit}
          className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 pb-5 sm:flex-none sm:overflow-visible sm:p-0"
        >
          {/* 소속 · 이름 — 항상 2열 */}
          <div className="grid grid-cols-2 gap-3">
            <Field label="소속" required>
              <select
                className={inputClass}
                value={draft.session}
                onChange={(e) => update("session", e.target.value as Session)}
              >
                <option value="오전">오전반</option>
                <option value="오후">오후반</option>
              </select>
            </Field>
            <Field label="이름" required>
              <input
                className={inputClass}
                value={draft.name}
                onChange={(e) => update("name", e.target.value)}
                required
              />
            </Field>
          </div>

          {/* 학년 · 반 · 성별 · 세례 — 모바일 2×2, PC 4열 */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <Field label="학년" required>
              <select
                className={inputClass}
                value={draft.grade}
                onChange={(e) => {
                  const grade = e.target.value;
                  // 새친구는 반 개념이 없으므로 전환 시 기존 반 값을 함께 비움
                  setDraft((prev) => ({
                    ...prev,
                    grade,
                    class: grade === "새친구" ? "" : prev.class,
                  }));
                }}
              >
                {GRADE_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g === "새친구" ? "새친구" : `${g}학년`}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="반" required={classRequired}>
              <input
                className={`${inputClass} disabled:cursor-not-allowed disabled:bg-ink/5 disabled:text-ink/40`}
                value={draft.class}
                onChange={(e) => update("class", e.target.value)}
                placeholder={draft.grade === "새친구" ? "(없음)" : classRequired ? "" : "(미배정)"}
                disabled={draft.grade === "새친구"}
                required={classRequired}
              />
            </Field>
            <Field label="성별">
              <select
                className={inputClass}
                value={draft.gender}
                onChange={(e) => update("gender", e.target.value)}
              >
                {GENDER_OPTIONS.map((g) => (
                  <option key={g} value={g}>
                    {g}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="세례">
              <select
                className={inputClass}
                value={draft.baptism}
                onChange={(e) => update("baptism", e.target.value)}
              >
                {/*
                  시트에 세례 값이 비어 있는 학생이 많아 '미선택'을 실제 option으로 둔다.
                  빈 문자열에 대응하는 option이 없으면 select는 selectedIndex=-1이 되어
                  빈 칸으로 보이는데, 그러면 "안 고른 것"과 "고를 수 없는 것"이 구분되지 않고
                  한 번 다른 값을 고르면 빈 값으로 되돌릴 수도 없다.
                  '미선택'(값 없음)과 '미세례'(세례를 받지 않았다는 기록)는 다른 뜻이다.
                */}
                <option value="">미선택</option>
                {BAPTISM_OPTIONS.map((b) => (
                  <option key={b} value={b}>
                    {b}
                  </option>
                ))}
                {/*
                  목록에 없는 기존 값(모태신앙·미수료 등)은 그 값만의 option을 임시로 덧붙인다.
                  ⚠️ 없으면 화면이 빈 칸으로 보이는데, 저장(PUT)은 updateRow로 행 전체를 덮어쓰므로
                  "비어 있네" 하고 다른 값을 고르는 순간 원래 기록이 소리 없이 사라진다.
                  목록을 정리해 시트 값을 통일하면 이 분기는 자연히 죽는다.
                */}
                {draft.baptism && !BAPTISM_OPTIONS.includes(draft.baptism) && (
                  <option value={draft.baptism}>{draft.baptism} (기존 값)</option>
                )}
              </select>
            </Field>
          </div>

          {/* 학교 · 학생 연락처 · 부모 연락처 — 모바일 2열(부모연락처 전체폭), PC 3열 */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            <Field label="학교">
              <input
                className={inputClass}
                value={draft.school}
                onChange={(e) => update("school", e.target.value)}
              />
            </Field>
            <Field label="학생 연락처">
              <PhoneInput
                className={inputClass}
                value={draft.phone}
                onChange={(v) => update("phone", v)}
                placeholder="010-0000-0000"
              />
            </Field>
            <div className="col-span-2 sm:col-span-1">
              <Field label="부모 연락처">
                <PhoneInput
                  className={inputClass}
                  value={draft.parentPhone}
                  onChange={(v) => update("parentPhone", v)}
                  placeholder="010-0000-0000"
                />
              </Field>
            </div>
          </div>

          {/* 생년월일 · 담당 교사 — 휴대폰은 1열(담당 교사 문구 `담임 A · 부담임 B`가 반 폭에 잘린다), PC 2열 */}
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Field label="생년월일">
              <input
                type="date"
                className={inputClass}
                value={draft.birthdate}
                onChange={(e) => update("birthdate", e.target.value)}
              />
            </Field>
            {/* 교사 반 배정에서 찾아 보여 주기만 한다. draft.teacher(시트 Teacher 칸)는 열 때 값 그대로 저장돼 보존된다 */}
            <Field label="담당 교사">
              {/* cn(twMerge)으로 inputClass의 bg-paper·focus 테두리를 덮는다 — 문자열을 이어 붙이면 bg-paper가 이겨 회색이 안 보인다 */}
              <input
                className={cn(inputClass, "cursor-default bg-ink/5 text-ink/70 focus:border-ink/15")}
                value={teacherLabel}
                title={teacherLabel}
                readOnly
              />
            </Field>
          </div>

          <Field label="주소">
            <input
              className={inputClass}
              value={draft.address}
              onChange={(e) => update("address", e.target.value)}
            />
          </Field>

          <Field label="비고">
            <textarea
              className={`${inputClass} min-h-16 resize-none`}
              value={draft.notes}
              onChange={(e) => update("notes", e.target.value)}
            />
          </Field>

          {student && (
              <>
                <div className="border-t border-ink/10" />

                <div className="grid grid-cols-2 gap-3">
                  {memberStats ? (
                    <>
                      <StatCard label="최근 3개월 출석률" count={memberStats.count3m} total={memberStats.total3m} />
                      <StatCard label="최근 1년 출석률" count={memberStats.count1y} total={memberStats.total1y} />
                    </>
                  ) : (
                    <>
                      <Skeleton className="h-[104px] rounded-xl" />
                      <Skeleton className="h-[104px] rounded-xl" />
                    </>
                  )}
                </div>

                <div className="rounded-xl border border-ink/10 bg-paper-deep/60 p-4">
                  <div className="mb-3 flex items-center gap-1.5">
                    <span className="text-base">📅</span>
                    <span className="text-sm font-semibold text-ink">출석 수정</span>
                  </div>
                  <div className="mb-3">
                    <Field label="예배일">
                      <select
                        className={inputClass}
                        value={attendDate}
                        onChange={(e) => {
                          setAttendDate(e.target.value);
                          setAttendMessage(null);
                        }}
                      >
                        {serviceDates.map((d) => (
                          <option key={d} value={d}>
                            {formatDateLabel(parseInputDate(d))}
                          </option>
                        ))}
                      </select>
                    </Field>
                    <p className="mt-1.5 text-xs text-ink/45">
                      {student.session} 예배 기준으로 기록됩니다
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={handleAddAttend}
                      disabled={attendStatus === "adding" || attendStatus === "cancelling"}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-all disabled:opacity-60 ${
                        attendStatus === "added"
                          ? "bg-green-600 opacity-80"
                          : "bg-green-500 hover:bg-green-600"
                      }`}
                    >
                      {attendStatus === "adding" ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          추가 중…
                        </>
                      ) : attendStatus === "added" ? (
                        "추가됨 ✓"
                      ) : (
                        "출석 추가"
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelAttend}
                      disabled={attendStatus === "adding" || attendStatus === "cancelling"}
                      className={`flex items-center justify-center gap-1.5 rounded-lg px-4 py-2 text-sm font-semibold text-white transition-all disabled:opacity-60 ${
                        attendStatus === "cancelled"
                          ? "bg-red-600 opacity-80"
                          : "bg-red-500 hover:bg-red-600"
                      }`}
                    >
                      {attendStatus === "cancelling" ? (
                        <>
                          <Loader2 className="size-4 animate-spin" />
                          취소 중…
                        </>
                      ) : attendStatus === "cancelled" ? (
                        "취소됨 ✓"
                      ) : (
                        "출석 취소"
                      )}
                    </button>
                  </div>

                  {attendMessage && (
                    <div className="mt-3 flex items-center gap-2 rounded-lg border border-red-300 bg-red-50 px-3 py-2.5 text-sm font-semibold text-red-600 animate-[rise-in_0.25s_ease-out]">
                      <TriangleAlert className="size-4 shrink-0" />
                      {attendMessage}
                    </div>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-xl border border-ink/10 bg-paper-deep/60 p-4">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-ink">장기결석</p>
                    <p className="mt-0.5 break-keep text-xs text-ink/75">
                      {hasUnsaved
                        ? "수정한 내용을 먼저 저장해 주세요"
                        : student.absentSince
                          ? `${student.absentSince}부터 장결 · 명단과 출석률에서 제외 중`
                          : "지정하면 명단과 출석률에서 빠집니다"}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setAbsenceOpen(true)}
                    disabled={hasUnsaved}
                    className="min-h-11 rounded-full border-[1.5px] border-ink/30 bg-paper px-4 text-sm font-semibold text-ink hover:border-ink/60 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {student.absentSince ? "장결 해제" : "장결 지정"}
                  </button>
                </div>
              </>
          )}

          {sameName.length > 0 && (
            <div
              role="alert"
              className="flex flex-col gap-2 rounded-xl border-[1.5px] border-stamp/60 bg-stamp/10 p-4 text-sm text-ink"
            >
              <p className="font-semibold">같은 이름의 장결자가 있습니다</p>
              <ul>
                {sameName.map((s, i) => (
                  <li key={i}>
                    {s.session}{" "}
                    {s.grade === "새친구" ? "새친구" : `${s.grade}학년 ${s.class ? `${s.class}반` : "반 미배정"}`}
                  </li>
                ))}
              </ul>
              <p className="break-keep">
                다시 나온 학생이면 새로 등록하지 말고 장결자 화면에서 해제해 주세요. 다른 학생이면 그대로 등록하면
                됩니다.
              </p>
              <button
                type="button"
                // 폼 제출이 아니라서 필수 칸을 직접 검사한다
                onClick={(e) => {
                  if (e.currentTarget.form?.reportValidity()) void save(true);
                }}
                disabled={isSaving}
                className="min-h-11 self-start rounded-full border-[1.5px] border-ink/30 bg-paper px-4 font-semibold hover:border-ink/60 disabled:opacity-40"
              >
                그래도 등록
              </button>
            </div>
          )}

          <div className="flex items-center justify-between gap-2 pt-1">
            {student && onDelete ? (
              confirmDelete ? (
                <div className="flex items-center gap-2 text-sm">
                  <span className="text-ink/60">정말 삭제할까요?</span>
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(false)}
                    className="rounded-full border border-ink/20 px-3 py-1 font-medium text-ink/60 hover:border-ink/40"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    disabled={isSaving}
                    onClick={async () => {
                      setIsSaving(true);
                      try {
                        await onDelete(student.id);
                        onOpenChange(false);
                      } catch {
                        setIsSaving(false);
                      }
                    }}
                    className="rounded-full bg-celebrate px-3 py-1 font-semibold text-paper hover:opacity-90 disabled:opacity-40"
                  >
                    삭제
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDelete(true)}
                  className="rounded-full border border-celebrate/40 px-3.5 py-1.5 text-sm font-semibold text-celebrate hover:bg-celebrate/10"
                >
                  삭제
                </button>
              )
            ) : (
              <span />
            )}

            {/* 삭제 확인 중에는 모바일에서만 이 묶음을 숨김 — 좁은 폭에서 삭제 취소/삭제 버튼과
                겹쳐 "취소"가 두 개로 보이는 문제 방지. sm+는 공간이 충분해 항상 노출. 삭제 취소 시 다시 보임 */}
            <div className={`items-center gap-2 ${confirmDelete ? "hidden sm:flex" : "flex"}`}>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                className="rounded-full border border-ink/20 px-4 py-1.5 text-sm font-medium text-ink/60 hover:border-ink/40 hover:text-ink"
              >
                취소
              </button>
              <button
                type="submit"
                disabled={isSaving}
                className="rounded-full bg-ink px-4 py-1.5 text-sm font-semibold text-paper hover:bg-ink/85 disabled:opacity-40"
              >
                {isSaving ? "저장 중…" : student ? "수정 완료" : "등록"}
              </button>
            </div>
          </div>
        </form>

        {isSaving && <LoadingOverlay />}

        {/* 이 팝업 안에 두어야 Esc가 위에 뜬 확인 창만 닫는다 */}
        {student && absenceOpen && (
          <AbsenceDialog
            student={student}
            classOptions={classOptions}
            onConfirm={async (payload) => {
              await onSetAbsence(payload);
              onOpenChange(false);
            }}
            onClose={() => setAbsenceOpen(false)}
          />
        )}
      </DialogContent>
    </Dialog>
  );
}
