// 장결 지정·해제 확인 창 — 장결자 화면과 학생 수정 팝업이 함께 쓴다.
// 해제하면 지정일이 지워져 되돌릴 수 없으므로 지정·해제 모두 한 번 확인한다.

"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { needsClass } from "@/lib/absence";
import type { AbsencePayload } from "@/api/students";
import type { Student } from "@/types";

interface AbsenceDialogProps {
  /** 장결이면 해제, 아니면 지정을 묻는다 */
  student: Student;
  /** 학년 → 지금 학생이 있는 반 번호 */
  classOptions: Record<string, string[]>;
  /** 실패하면 던진다 — 창을 닫지 않고 이유를 보여 준다 */
  onConfirm: (payload: AbsencePayload) => Promise<unknown>;
  onClose: () => void;
}

export function AbsenceDialog({ student: current, classOptions, onConfirm, onClose }: AbsenceDialogProps) {
  // 처리 중 명단이 새로 오면 지정↔해제 문구가 뒤집히지 않게 열 때 값으로 고정한다
  const [student] = useState(current);
  const [cls, setCls] = useState("");
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const releasing = !!student.absentSince;
  const mustPickClass = releasing && needsClass(student.grade, student.class);
  const classes = classOptions[student.grade] ?? [];

  async function handleConfirm() {
    if (isSaving) return;
    setIsSaving(true);
    setError("");
    try {
      await onConfirm({ id: student.id, absent: !releasing, ...(mustPickClass ? { class: cls } : {}) });
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "처리하지 못했습니다. 다시 시도해주세요.");
      setIsSaving(false);
    }
  }

  return (
    // 저장 중에는 닫지 않는다 — 닫힌 뒤 실패하면 알릴 곳이 없다
    <Dialog open onOpenChange={(open) => !open && !isSaving && onClose()}>
      <DialogContent
        showCloseButton={false}
        className="rounded-2xl border-[1.5px] border-ink/15 bg-paper p-6 ring-0 sm:max-w-sm"
      >
        <DialogHeader>
          <DialogTitle className="break-keep text-center font-display text-lg leading-snug font-bold text-ink">
            {student.name} 학생을 {releasing ? "장결에서 해제할까요?" : "장결로 지정할까요?"}
          </DialogTitle>
        </DialogHeader>

        <p className="break-keep text-center text-sm text-ink/75">
          {releasing
            ? "원래 명단으로 돌아가고, 지난 출석률에도 다시 포함됩니다."
            : "가장 최근 예배일부터 명단과 출석률에서 빠집니다. 다시 나온 날은 이름 검색으로 체크할 수 있습니다."}
        </p>

        {mustPickClass &&
          (classes.length > 0 ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold text-ink/75">{student.grade}학년 몇 반으로 보낼까요?</span>
              <select
                value={cls}
                onChange={(e) => setCls(e.target.value)}
                className="min-h-11 rounded-lg border border-ink/25 bg-paper px-3 text-base text-ink outline-none focus:border-ink/50"
              >
                <option value="">반을 골라 주세요</option>
                {classes.map((c) => (
                  <option key={c} value={c}>
                    {c}반
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <p className="break-keep rounded-lg bg-paper-deep px-3 py-2.5 text-sm text-ink/75">
              고를 수 있는 {student.grade}학년 반이 없습니다. 학생 정보에서 반을 먼저 입력해 주세요.
            </p>
          ))}

        {error && (
          <p
            role="alert"
            className="break-keep rounded-lg border border-celebrate/40 bg-celebrate/10 px-3 py-2.5 text-sm font-semibold text-celebrate"
          >
            {error}
          </p>
        )}

        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="min-h-11 rounded-full border border-ink/25 text-sm font-semibold text-ink/75 hover:border-ink/45 disabled:opacity-40"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleConfirm}
            disabled={isSaving || (mustPickClass && !cls)}
            className="min-h-11 rounded-full bg-ink text-sm font-semibold text-paper hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isSaving ? "처리 중…" : releasing ? "장결 해제" : "장결 지정"}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
