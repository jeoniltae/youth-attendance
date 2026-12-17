// 장결자 화면 본문 — 장결자/후보 탭, PC 표·휴대폰 목록, 지정·해제, 학생 정보 수정.
// 인증 뒤에만 마운트한다(app/absentees/page.tsx)

"use client";

import { useMemo, useState } from "react";
import { Skeleton } from "@/components/common/Skeleton";
import { AbsenceDialog } from "@/components/absentees/AbsenceDialog";
import { ReturnedNotice, type ReturnedStudent } from "@/components/absentees/ReturnedNotice";
import { StudentForm, type StudentDraft } from "@/components/students/StudentForm";
import { useAbsences } from "@/hooks/useAbsences";
import { useStudents } from "@/hooks/useStudents";
import { useTeachers } from "@/hooks/useTeachers";
import { CANDIDATE_WEEKS, type AbsenceStat } from "@/lib/absence-overview";
import { monthDayLabel } from "@/lib/date";
import { classOptionsByGrade } from "@/lib/group-members";
import { homeroomLabel, homeroomOf, newFamilyLabel, newFamilyTeachersOf } from "@/lib/homeroom";
import type { Session, Student, Teacher } from "@/types";

type Tab = "absentees" | "candidates";

function whereOf(s: Student): string {
  if (s.grade === "새친구") return "새친구";
  return `${s.grade}학년 ${s.class ? `${s.class}반` : "반 미배정"}`;
}

function teacherOf(s: Student, teachers: Teacher[]): string {
  return s.grade === "새친구"
    ? newFamilyLabel(newFamilyTeachersOf(teachers))
    : homeroomLabel(homeroomOf(teachers, s.grade, s.class));
}

// 학년 → 반 → 이름. "새친구"는 숫자 학년 뒤로 간다
function byClass(a: Student, b: Student): number {
  return (
    a.grade.localeCompare(b.grade, "ko", { numeric: true }) ||
    a.class.localeCompare(b.class, "ko", { numeric: true }) ||
    a.name.localeCompare(b.name, "ko")
  );
}

function NameButton({ student, onSelect }: { student: Student; onSelect: (student: Student) => void }) {
  return (
    <button
      type="button"
      aria-label={`${student.name} 정보 수정`}
      onClick={() => onSelect(student)}
      className="min-h-11 min-w-11 text-left text-base font-semibold text-ink underline decoration-ink/30 underline-offset-4"
    >
      {student.name}
    </button>
  );
}

function ActionButton({ student, onAction }: { student: Student; onAction: (student: Student) => void }) {
  const label = student.absentSince ? "해제" : "지정";
  return (
    <button
      type="button"
      aria-label={`${student.name} 장결 ${label}`}
      onClick={() => onAction(student)}
      className={`min-h-11 shrink-0 rounded-full border-[1.5px] bg-paper px-4 text-sm font-semibold whitespace-nowrap text-ink ${
        student.absentSince ? "border-ink/30 hover:border-ink/60" : "border-stamp hover:bg-stamp/10"
      }`}
    >
      {label}
    </button>
  );
}

interface ListProps {
  students: Student[];
  stats: Record<string, AbsenceStat>;
  teachers: Teacher[];
  /** 후보 목록은 지정일·비고 칸이 없다 */
  candidates: boolean;
  onSelect: (student: Student) => void;
  onAction: (student: Student) => void;
}

// 방금 지정한 학생은 집계가 다시 올 때까지 stat이 없다 — "출석 없음"으로 단정하지 않고 비워 둔다
function LastDate({ stat }: { stat: AbsenceStat | undefined }) {
  if (!stat) return null;
  if (!stat.lastDate) return <>올해 출석 없음</>;
  return stat.recent ? (
    <span className="rounded-full bg-teal/15 px-2.5 py-1 font-semibold">{monthDayLabel(stat.lastDate)} 출석</span>
  ) : (
    <>{stat.lastDate}</>
  );
}

function AbsenceTable({ students, stats, teachers, candidates, onSelect, onAction }: ListProps) {
  const head = "border-b-[1.5px] border-ink bg-paper-deep px-3 py-2.5 text-left font-semibold whitespace-nowrap";
  const cell = "border-b border-ink/12 px-3 py-2 tabular-nums";
  return (
    <div className="hidden overflow-hidden rounded-2xl border-[1.5px] border-ink/25 lg:block">
      <table className="w-full border-separate border-spacing-0 text-sm text-ink [&_tbody_tr:last-child>*]:border-b-0">
        <thead>
          <tr>
            <th scope="col" className={head}>이름</th>
            <th scope="col" className={head}>마지막 출석일</th>
            <th scope="col" className={head}>결석</th>
            {!candidates && <th scope="col" className={head}>장결 지정일</th>}
            <th scope="col" className={head}>생일</th>
            <th scope="col" className={head}>담당 교사</th>
            {!candidates && <th scope="col" className={`${head} w-1/4`}>비고</th>}
            <th scope="col" className={`${head} text-right`}>관리</th>
          </tr>
        </thead>
        <tbody>
          {students.map((s) => {
            const stat = stats[s.id];
            return (
              <tr key={s.id}>
                <th scope="row" className={`${cell} text-left font-normal whitespace-nowrap`}>
                  <NameButton student={s} onSelect={onSelect} />
                  <span className="block text-ink/75">{whereOf(s)}</span>
                </th>
                <td className={`${cell} whitespace-nowrap`}>
                  <LastDate stat={stat} />
                </td>
                <td className={`${cell} font-semibold whitespace-nowrap`}>{stat && `${stat.missedWeeks}주`}</td>
                {!candidates && <td className={`${cell} whitespace-nowrap`}>{s.absentSince}</td>}
                <td className={`${cell} whitespace-nowrap`}>{s.birthdate && monthDayLabel(s.birthdate)}</td>
                <td className={`${cell} break-keep`}>{teacherOf(s, teachers)}</td>
                {!candidates && <td className={`${cell} break-words whitespace-pre-line`}>{s.notes}</td>}
                <td className={`${cell} text-right`}>
                  <ActionButton student={s} onAction={onAction} />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function mobileLine(s: Student, stat: AbsenceStat | undefined): string {
  if (!stat) return "";
  if (stat.recent) return `${monthDayLabel(stat.lastDate)} 출석`;
  if (stat.lastDate) return `마지막 출석 ${stat.lastDate} · ${stat.missedWeeks}주 결석`;
  return s.absentSince
    ? `올해 출석 없음 · ${s.absentSince}부터 장결`
    : `올해 출석 없음 · ${stat.missedWeeks}주 결석`;
}

function AbsenceList({ students, stats, candidates, onSelect, onAction }: ListProps) {
  return (
    <ul className="divide-y divide-ink/12 overflow-hidden rounded-2xl border-[1.5px] border-ink/25 lg:hidden">
      {students.map((s) => (
        <li key={s.id} className="flex items-center justify-between gap-3 px-3.5 py-2">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2">
              <NameButton student={s} onSelect={onSelect} />
              <span className="text-sm text-ink/75">{whereOf(s)}</span>
            </div>
            <p className="break-keep text-sm tabular-nums text-ink">{mobileLine(s, stats[s.id])}</p>
            {!candidates && s.notes && (
              <p className="text-sm break-words whitespace-pre-line text-ink/75">{s.notes}</p>
            )}
          </div>
          <ActionButton student={s} onAction={onAction} />
        </li>
      ))}
    </ul>
  );
}

export function AbsenteeBoard({ session }: { session: Session }) {
  const [tab, setTab] = useState<Tab>("absentees");
  const [editing, setEditing] = useState<Student | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [target, setTarget] = useState<Student | null>(null);

  const studentsHook = useStudents(session);
  const { teachers } = useTeachers(session);
  const absences = useAbsences(session);

  const { students } = studentsHook;
  const overview = absences.data;
  const absentees = useMemo(() => students.filter((s) => s.absentSince).sort(byClass), [students]);
  const candidates = useMemo(() => {
    const ids = new Set(overview?.candidateIds);
    return students.filter((s) => !s.absentSince && ids.has(s.id)).sort(byClass);
  }, [students, overview]);
  const classOptions = useMemo(() => classOptionsByGrade(students), [students]);
  const returned = useMemo<ReturnedStudent[]>(
    () =>
      absentees
        .flatMap((student) => {
          const stat = overview?.stats[student.id];
          return stat?.recent ? [{ student, stat, where: whereOf(student) }] : [];
        })
        .sort((a, b) => b.stat.lastDate.localeCompare(a.stat.lastDate)),
    [absentees, overview],
  );

  if (studentsHook.isLoading || absences.isLoading) {
    return (
      <div className="flex flex-col gap-3">
        <Skeleton className="h-12 w-72 rounded-full" />
        {Array.from({ length: 5 }).map((_, i) => (
          <Skeleton key={i} className="h-16 rounded-2xl" />
        ))}
      </div>
    );
  }
  // 받아 둔 명단이 있으면 다시 받다 실패해도 그대로 보여 준다 — 열어 둔 팝업의 입력이 사라지지 않게 한다
  if ((studentsHook.isError && students.length === 0) || !overview) {
    return (
      <p className="py-12 text-center text-sm text-celebrate">
        데이터를 불러오지 못했습니다. 새로고침 후 다시 시도해주세요.
      </p>
    );
  }

  function openForm(student: Student) {
    setEditing(student);
    setFormOpen(true);
  }

  async function handleSave(draft: StudentDraft) {
    if (!editing) return;
    await studentsHook.update({ id: editing.id, attendanceRate: editing.attendanceRate, ...draft });
  }

  const isCandidates = tab === "candidates";
  const list = isCandidates ? candidates : absentees;
  const emptyText = !isCandidates
    ? "장결자가 없습니다"
    : overview.serviceWeeks < CANDIDATE_WEEKS
      ? `올해 예배가 있던 주일이 아직 ${overview.serviceWeeks}번입니다. ${CANDIDATE_WEEKS}번이 쌓이면 후보가 나옵니다.`
      : `주일 ${CANDIDATE_WEEKS}번을 연속으로 결석한 학생이 없습니다`;
  const listProps: ListProps = {
    students: list,
    stats: overview.stats,
    teachers,
    candidates: isCandidates,
    onSelect: openForm,
    onAction: setTarget,
  };

  return (
    <>
      <ReturnedNotice returned={returned} onSelect={openForm} onRelease={setTarget} />

      <div className="flex flex-col gap-3">
        <div className="sticky top-0 z-10 flex gap-2 border-b-[1.5px] border-ink/20 bg-paper py-2">
          {(
            [
              ["absentees", `장결자 ${absentees.length}명`],
              ["candidates", `장결 후보 ${candidates.length}명`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => setTab(key)}
              className={`min-h-12 flex-1 rounded-full border-[1.5px] border-ink px-3 text-base font-semibold whitespace-nowrap sm:flex-none sm:px-6 ${
                tab === key ? "bg-ink text-paper" : "bg-paper text-ink hover:bg-paper-deep"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {isCandidates && list.length > 0 && (
          <p className="text-sm break-keep text-ink/75">
            예배가 있던 주일 {CANDIDATE_WEEKS}번을 연속으로 결석한 학생입니다. 확인한 뒤 지정해 주세요.
          </p>
        )}

        {list.length === 0 ? (
          <p className="py-12 text-center text-sm break-keep text-ink/75">{emptyText}</p>
        ) : (
          <>
            <AbsenceTable {...listProps} />
            <AbsenceList {...listProps} />
          </>
        )}
      </div>

      <StudentForm
        open={formOpen}
        onOpenChange={setFormOpen}
        session={session}
        student={editing}
        teachers={teachers}
        classOptions={classOptions}
        onSave={handleSave}
        onDelete={studentsHook.remove}
        onSetAbsence={studentsHook.setAbsence}
      />
      {target && (
        <AbsenceDialog
          student={target}
          classOptions={classOptions}
          onConfirm={studentsHook.setAbsence}
          onClose={() => setTarget(null)}
        />
      )}
    </>
  );
}
