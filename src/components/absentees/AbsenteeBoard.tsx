// 장결자 화면 본문 — 장결자/후보 탭, PC 표·휴대폰 목록, 지정·해제, 학생 정보 수정.
// 인증 뒤에만 마운트한다(app/absentees/page.tsx)

"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Skeleton } from "@/components/common/Skeleton";
import { AbsenceDialog } from "@/components/absentees/AbsenceDialog";
import { BulkAbsenceDialog } from "@/components/absentees/BulkAbsenceDialog";
import type { BulkAbsenceResult } from "@/api/absences";
import { needsClass } from "@/lib/absence";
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

// 체크 칸 — 누르는 영역은 44px, 실제 체크박스라 키보드·화면 읽기 프로그램이 그대로 쓴다
function SelectBox({
  label,
  checked,
  indeterminate = false,
  onChange,
}: {
  label: string;
  checked: boolean;
  indeterminate?: boolean;
  onChange: () => void;
}) {
  return (
    <label className="inline-flex size-11 shrink-0 cursor-pointer items-center justify-center">
      <input
        type="checkbox"
        aria-label={label}
        checked={checked}
        onChange={onChange}
        ref={(el) => {
          if (el) el.indeterminate = indeterminate;
        }}
        className="size-5 cursor-pointer accent-ink"
      />
    </label>
  );
}

interface SelectionBarProps {
  count: number;
  /** true면 지정, false면 해제 */
  absent: boolean;
  /** PC는 탭 아래 둥근 막대, 휴대폰·태블릿은 화면 아래 고정 막대 */
  variant: "pc" | "mobile";
  onClear: () => void;
  onAct: () => void;
}

function SelectionBar({ count, absent, variant, onClear, onAct }: SelectionBarProps) {
  const shape =
    variant === "pc"
      ? "w-full rounded-full px-4 py-1.5"
      : "fixed inset-x-0 bottom-0 z-20 rounded-t-2xl px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] shadow-[0_-8px_20px_rgba(25,50,91,0.18)] lg:hidden";
  return (
    <div role="region" aria-label="선택한 학생" className={`flex items-center gap-2 bg-ink text-paper ${shape}`}>
      <span className="font-semibold whitespace-nowrap">{count}명 선택됨</span>
      <span className="flex-1" />
      <button
        type="button"
        onClick={onClear}
        className="min-h-11 rounded-full border-[1.5px] border-paper/50 px-4 text-sm font-semibold whitespace-nowrap hover:border-paper"
      >
        선택 해제
      </button>
      <button
        type="button"
        onClick={onAct}
        className="min-h-11 rounded-full bg-paper px-5 text-sm font-semibold whitespace-nowrap text-ink hover:bg-paper-deep"
      >
        {count}명 {absent ? "장결 지정" : "장결 해제"}
      </button>
    </div>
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
  selected: Set<string>;
  onToggle: (id: string) => void;
  onToggleAll: () => void;
  /** 휴대폰 전체 선택 옆 안내 */
  hint: string;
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

function allState(students: Student[], selected: Set<string>) {
  const all = selected.size > 0 && selected.size === students.length;
  return { checked: all, indeterminate: selected.size > 0 && !all };
}

function AbsenceTable({
  students,
  stats,
  teachers,
  candidates,
  onSelect,
  onAction,
  selected,
  onToggle,
  onToggleAll,
}: ListProps) {
  // 비고만 왼쪽 정렬 — 여러 줄 글이라 가운데면 읽기 어렵다
  const head = "border-b-[1.5px] border-ink bg-paper-deep px-3 py-2.5 text-center font-semibold whitespace-nowrap";
  const cell = "border-b border-ink/12 px-3 py-2 text-center tabular-nums";
  return (
    <div className="hidden overflow-hidden rounded-2xl border-[1.5px] border-ink/25 lg:block">
      <table className="w-full border-separate border-spacing-0 text-sm text-ink [&_tbody_tr:last-child>*]:border-b-0">
        <thead>
          <tr>
            <th scope="col" className={`${head} w-14 px-0`}>
              <SelectBox label="전체 선택" {...allState(students, selected)} onChange={onToggleAll} />
            </th>
            <th scope="col" className={head}>이름</th>
            <th scope="col" className={head}>마지막 출석일</th>
            <th scope="col" className={head}>결석</th>
            {!candidates && <th scope="col" className={head}>장결 지정일</th>}
            <th scope="col" className={head}>생일</th>
            <th scope="col" className={head}>담당 교사</th>
            {!candidates && <th scope="col" className={`${head} w-1/4 text-left`}>비고</th>}
            <th scope="col" className={head}>관리</th>
          </tr>
        </thead>
        <tbody>
          {students.map((s) => {
            const stat = stats[s.id];
            const isPicked = selected.has(s.id);
            return (
              <tr key={s.id} className={isPicked ? "bg-paper-deep/60" : undefined}>
                <td className={`${cell} px-0`}>
                  <SelectBox label={`${s.name} 선택`} checked={isPicked} onChange={() => onToggle(s.id)} />
                </td>
                <th scope="row" className={`${cell} font-normal whitespace-nowrap`}>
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
                {!candidates && <td className={`${cell} text-left break-words whitespace-pre-line`}>{s.notes}</td>}
                <td className={cell}>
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

function AbsenceList({
  students,
  stats,
  candidates,
  onSelect,
  onAction,
  selected,
  onToggle,
  onToggleAll,
  hint,
}: ListProps) {
  return (
    <div className="flex flex-col gap-1 lg:hidden">
      <div className="flex items-center gap-1">
        <SelectBox label="전체 선택" {...allState(students, selected)} onChange={onToggleAll} />
        <p className="break-keep text-sm text-ink/75">
          <b className="font-semibold text-ink">전체 선택</b> · {hint}
        </p>
      </div>
    <ul className="divide-y divide-ink/12 overflow-hidden rounded-2xl border-[1.5px] border-ink/25">
      {students.map((s) => (
        <li
          key={s.id}
          className={`flex items-center justify-between gap-2 py-2 pr-3.5 pl-1 ${selected.has(s.id) ? "bg-paper-deep/60" : ""}`}
        >
          <SelectBox label={`${s.name} 선택`} checked={selected.has(s.id)} onChange={() => onToggle(s.id)} />
          <div className="min-w-0 flex-1">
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
    </div>
  );
}

export function AbsenteeBoard({ session }: { session: Session }) {
  const [tab, setTab] = useState<Tab>("absentees");
  const [editing, setEditing] = useState<Student | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [target, setTarget] = useState<Student | null>(null);
  // 오전·오후를 바꾸면 화면이 다시 마운트되어 선택이 저절로 빈다(app/absentees/page.tsx의 key)
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [bulk, setBulk] = useState<{ students: Student[]; absent: boolean } | null>(null);
  const [message, setMessage] = useState("");
  const messageRef = useRef<HTMLParagraphElement>(null);

  // 처리가 끝나면 선택 막대가 사라진다 — 포커스를 결과 문구로 옮겨 키보드 위치를 잃지 않게 한다
  useEffect(() => {
    if (message) messageRef.current?.focus();
  }, [message]);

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
  // 명단이 새로 와 목록에서 사라진 학생은 선택에서도 빠진다 — 지금 목록과 겹치는 id만 센다
  const selected = new Set(list.filter((s) => selectedIds.includes(s.id)).map((s) => s.id));
  const emptyText = !isCandidates
    ? "장결자가 없습니다"
    : overview.serviceWeeks < CANDIDATE_WEEKS
      ? `올해 예배가 있던 주일이 아직 ${overview.serviceWeeks}번입니다. ${CANDIDATE_WEEKS}번이 쌓이면 후보가 나옵니다.`
      : `주일 ${CANDIDATE_WEEKS}번을 연속으로 결석한 학생이 없습니다`;
  const hint = isCandidates
    ? `예배가 있던 주일 ${CANDIDATE_WEEKS}번을 연속으로 결석한 학생입니다. 확인한 뒤 지정해 주세요. 왼쪽 칸을 체크하면 여러 명을 한 번에 지정할 수 있어요.`
    : "왼쪽 칸을 체크하면 여러 명을 한 번에 해제할 수 있어요";

  function changeSelection(ids: string[]) {
    setSelectedIds(ids);
    setMessage("");
  }

  function changeTab(next: Tab) {
    setTab(next);
    changeSelection([]);
  }

  function openBulk() {
    const picked = list.filter((s) => selected.has(s.id));
    // 반 없는 학생 한 명이면 반을 고르는 한 명용 창을 연다
    if (!isCandidates && picked.length === 1 && needsClass(picked[0].grade, picked[0].class)) {
      setTarget(picked[0]);
      return;
    }
    setBulk({ students: picked, absent: isCandidates });
  }

  function handleBulkDone(absent: boolean, result: BulkAbsenceResult, skippedNames: string[]) {
    const nameOf = (id: string) => students.find((s) => s.id === id)?.name ?? "";
    const skipped = [...new Set([...skippedNames, ...result.skipped.map(nameOf)])].filter(Boolean);
    let text = `${result.updated.length}명을 ${absent ? "장결자로 지정했습니다." : "장결에서 해제했습니다."}`;
    if (skipped.length > 0) text += ` 반을 골라야 하는 ${skipped.join(", ")} 학생은 한 명씩 해제해 주세요.`;
    if (result.notFound.length > 0) text += ` ${result.notFound.length}명은 그사이 삭제되어 처리하지 못했습니다.`;
    setBulk(null);
    setSelectedIds([]);
    setMessage(text);
  }

  const listProps: ListProps = {
    students: list,
    stats: overview.stats,
    teachers,
    candidates: isCandidates,
    onSelect: openForm,
    onAction: setTarget,
    selected,
    onToggle: (id) =>
      changeSelection(selected.has(id) ? [...selected].filter((x) => x !== id) : [...selected, id]),
    onToggleAll: () =>
      changeSelection(selected.size === list.length ? [] : list.map((s) => s.id)),
    hint,
  };

  return (
    <>
      <ReturnedNotice returned={returned} onSelect={openForm} onRelease={setTarget} />

      <div className="flex flex-col gap-3">
        {/* PC 선택 막대는 탭 줄과 같은 sticky 칸에 둬 내려도 함께 붙고 겹치지 않는다 */}
        <div className="sticky top-0 z-10 flex flex-col gap-2 border-b-[1.5px] border-ink/20 bg-paper py-2">
          <div className="flex gap-2">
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
                onClick={() => changeTab(key)}
                className={`min-h-12 flex-1 rounded-full border-[1.5px] border-ink px-3 text-base font-semibold whitespace-nowrap sm:flex-none sm:px-6 ${
                  tab === key ? "bg-ink text-paper" : "bg-paper text-ink hover:bg-paper-deep"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
          {/* 고르기 전에는 같은 자리에 안내를 둬, 체크해도 표가 밀리지 않는다 */}
          {list.length > 0 && (
            <div className="hidden min-h-14 items-center lg:flex">
              {selected.size > 0 ? (
                <SelectionBar
                  count={selected.size}
                  absent={isCandidates}
                  variant="pc"
                  onClear={() => changeSelection([])}
                  onAct={openBulk}
                />
              ) : (
                <p className="text-sm break-keep text-ink/75">{hint}</p>
              )}
            </div>
          )}
        </div>

        {message && (
          <p
            ref={messageRef}
            role="status"
            tabIndex={-1}
            className="rounded-xl border-[1.5px] border-teal/60 bg-teal/10 px-4 py-3 text-sm font-semibold break-keep text-ink outline-none focus-visible:ring-2 focus-visible:ring-ink/40"
          >
            {message}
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

        {/* 휴대폰·태블릿 아래 고정 막대가 마지막 줄을 가리지 않게 자리를 비워 둔다 */}
        {selected.size > 0 && (
          <>
            <div aria-hidden className="h-24 lg:hidden" />
            <SelectionBar
              count={selected.size}
              absent={isCandidates}
              variant="mobile"
              onClear={() => changeSelection([])}
              onAct={openBulk}
            />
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
      {bulk && (
        <BulkAbsenceDialog
          students={bulk.students}
          absent={bulk.absent}
          onConfirm={(ids) => studentsHook.setAbsenceMany({ ids, absent: bulk.absent })}
          onDone={(result, skippedNames) => handleBulkDone(bulk.absent, result, skippedNames)}
          onClose={() => setBulk(null)}
        />
      )}
    </>
  );
}
