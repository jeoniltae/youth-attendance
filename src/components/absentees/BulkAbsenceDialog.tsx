// 여러 명 장결 지정·해제 확인 창 — 고른 이름을 보여 주고, 반을 골라야 하는 학생은 빼고 해제한다

"use client";

import { useState } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { needsClass } from "@/lib/absence";
import type { BulkAbsenceResult } from "@/api/absences";
import type { Student } from "@/types";

/** 접었을 때 보이는 이름 수 */
const PREVIEW_NAMES = 8;

interface BulkAbsenceDialogProps {
  /** 고른 학생 — 처리 중 명단이 새로 와도 문구가 바뀌지 않게 열 때 값으로 고정한다 */
  students: Student[];
  /** true면 지정, false면 해제 */
  absent: boolean;
  /** 실패하면 던진다 — 창을 닫지 않고 이유를 보여 준다 */
  onConfirm: (ids: string[]) => Promise<BulkAbsenceResult>;
  /** skippedNames는 이 창에서 미리 뺀 학생(반을 골라야 하는 학생) */
  onDone: (result: BulkAbsenceResult, skippedNames: string[]) => void;
  onClose: () => void;
}

export function BulkAbsenceDialog({ students: picked, absent, onConfirm, onDone, onClose }: BulkAbsenceDialogProps) {
  const [students] = useState(picked);
  const [showAll, setShowAll] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const skip = absent ? [] : students.filter((s) => needsClass(s.grade, s.class));
  const ok = absent ? students : students.filter((s) => !needsClass(s.grade, s.class));
  const skipNames = skip.map((s) => s.name).join(", ");
  const blocked = ok.length === 0;
  const shown = showAll ? ok : ok.slice(0, PREVIEW_NAMES);
  const action = absent ? "장결 지정" : "장결 해제";

  async function handleConfirm() {
    if (isSaving) return;
    setIsSaving(true);
    setError("");
    try {
      const result = await onConfirm(ok.map((s) => s.id));
      onDone(result, skip.map((s) => s.name));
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
        className="rounded-2xl border-[1.5px] border-ink/15 bg-paper p-6 ring-0 sm:max-w-md"
      >
        <DialogHeader>
          <DialogTitle className="break-keep text-center font-display text-lg leading-snug font-bold text-ink">
            {blocked
              ? "한 번에 해제할 수 없어요"
              : `${ok.length}명을 ${absent ? "장결로 지정할까요?" : "장결에서 해제할까요?"}`}
          </DialogTitle>
        </DialogHeader>

        {blocked ? (
          <>
            <p className="break-keep text-center text-sm text-ink/75">
              {skipNames} 학생은 반이 정해지지 않아 돌아갈 반을 골라야 합니다. 목록에서 학생마다 해제 버튼을 눌러 주세요.
            </p>
            <button
              type="button"
              onClick={onClose}
              className="min-h-11 rounded-full bg-ink text-sm font-semibold text-paper hover:bg-ink/85"
            >
              확인
            </button>
          </>
        ) : (
          <>
            <div className="flex max-h-44 flex-col items-center overflow-y-auto">
              <ul className="flex flex-wrap justify-center gap-1.5">
                {shown.map((s) => (
                  <li key={s.id} className="rounded-full bg-paper-deep px-2.5 py-1 text-sm font-semibold text-ink">
                    {s.name}
                  </li>
                ))}
              </ul>
              {ok.length > PREVIEW_NAMES && (
                <button
                  type="button"
                  aria-expanded={showAll}
                  onClick={() => setShowAll((v) => !v)}
                  className="min-h-11 px-2 text-sm font-semibold text-ink underline decoration-ink/30 underline-offset-4"
                >
                  {showAll ? "접기" : `외 ${ok.length - PREVIEW_NAMES}명 모두 보기`}
                </button>
              )}
            </div>

            <p className="break-keep text-center text-sm text-ink/75">
              {absent
                ? "가장 최근 예배일부터 명단과 출석률에서 빠집니다. 다시 나온 날은 이름 검색으로 체크할 수 있습니다."
                : "원래 명단으로 돌아가고, 지난 출석률에도 다시 포함됩니다. 지정일이 지워져 되돌릴 수 없습니다."}
            </p>

            {skip.length > 0 && (
              <p className="break-keep rounded-lg bg-paper-deep px-3 py-2.5 text-sm text-ink">
                반을 골라야 하는 <b>{skipNames}</b> 학생은 빼고 해제합니다. 이 학생은 한 명씩 해제해 주세요.
              </p>
            )}

            {error && (
              <p
                role="alert"
                className="break-keep rounded-lg border border-celebrate/40 bg-celebrate/10 px-3 py-2.5 text-sm font-semibold text-ink"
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
                disabled={isSaving}
                className="min-h-11 rounded-full bg-ink text-sm font-semibold text-paper hover:bg-ink/85 disabled:cursor-not-allowed disabled:opacity-40"
              >
                {isSaving ? "처리 중…" : `${ok.length}명 ${action}`}
              </button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
