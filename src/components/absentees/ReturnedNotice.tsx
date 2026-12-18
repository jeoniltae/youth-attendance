// 다시 출석한 장결자 알림 — 0명이면 그리지 않고, 1명은 한 문장, 2명부터 한 줄씩, 4명부터 접는다

"use client";

import { useState } from "react";
import { monthDayLabel } from "@/lib/date";
import type { AbsenceStat } from "@/lib/absence-overview";
import type { Student } from "@/types";

/** 접었을 때 보이는 인원 */
const PREVIEW_COUNT = 3;

export interface ReturnedStudent {
  student: Student;
  stat: AbsenceStat;
  /** "1학년 2반" */
  where: string;
}

interface ReturnedNoticeProps {
  /** 최근에 출석한 순서 */
  returned: ReturnedStudent[];
  onSelect: (student: Student) => void;
  onRelease: (student: Student) => void;
}

const BOX = "rounded-2xl border-[1.5px] border-teal/60 bg-teal/10 px-4 py-3.5 sm:px-6";

function ReleaseButton({ student, onRelease }: { student: Student; onRelease: (student: Student) => void }) {
  return (
    <button
      type="button"
      aria-label={`${student.name} 장결 해제`}
      onClick={() => onRelease(student)}
      className="min-h-11 shrink-0 rounded-full bg-teal px-4 text-sm font-semibold text-paper hover:opacity-90"
    >
      해제
    </button>
  );
}

export function ReturnedNotice({ returned, onSelect, onRelease }: ReturnedNoticeProps) {
  const [expanded, setExpanded] = useState(false);
  if (returned.length === 0) return null;

  if (returned.length === 1) {
    const { student, stat } = returned[0];
    return (
      <section aria-label="다시 출석한 학생" className={`flex items-center justify-between gap-3 ${BOX}`}>
        <p className="break-keep text-sm text-ink sm:text-base">
          <b>{student.name}</b> 학생이 {monthDayLabel(stat.lastDate)}에 다시 출석했습니다(지정 후{" "}
          {stat.attendedSince}번). 계속 나오면 장결을 해제해 주세요.
        </p>
        <ReleaseButton student={student} onRelease={onRelease} />
      </section>
    );
  }

  const hidden = returned.length - PREVIEW_COUNT;
  return (
    <section aria-label="다시 출석한 학생" className={BOX}>
      <h2 className="font-display text-lg font-bold text-ink">다시 출석한 학생 {returned.length}명</h2>
      <p className="text-sm text-ink/75">계속 나오면 장결을 해제해 주세요.</p>
      <ul className="mt-2">
        {(expanded ? returned : returned.slice(0, PREVIEW_COUNT)).map(({ student, stat, where }) => (
          <li key={student.id} className="flex items-center justify-between gap-3 border-t border-teal/30 py-1.5">
            <div className="flex min-w-0 flex-wrap items-center gap-x-3">
              <button
                type="button"
                aria-label={`${student.name} 정보 수정`}
                onClick={() => onSelect(student)}
                className="min-h-11 min-w-11 text-left text-base font-semibold text-ink underline decoration-ink/30 underline-offset-4"
              >
                {student.name}
              </button>
              <span className="text-sm text-ink/75">{where}</span>
              <span className="text-sm whitespace-nowrap text-ink">
                {monthDayLabel(stat.lastDate)} 출석, 지정 후 <b>{stat.attendedSince}번</b>
              </span>
            </div>
            <ReleaseButton student={student} onRelease={onRelease} />
          </li>
        ))}
      </ul>
      {hidden > 0 && (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((on) => !on)}
          className="mx-auto block min-h-11 px-4 text-sm font-semibold text-ink underline underline-offset-4"
        >
          {expanded ? "접기" : `${hidden}명 더 보기`}
        </button>
      )}
    </section>
  );
}
