// 이름 검색 체크 직후 알림 — "이름 출석 · 실행 취소", 5초 뒤 사라짐, 키보드 바로 위에 뜬다
//
// iOS는 키보드가 올라와도 화면(레이아웃) 높이를 줄이지 않아 bottom 고정 요소가 키보드에 가려진다.
// visualViewport(실제로 보이는 영역)의 아래 끝을 기준으로 띄운다.

"use client";

import { useEffect, useState } from "react";

export const UNDO_TOAST_MS = 5000;

interface UndoToastProps {
  name: string;
  text: string;
  actionLabel: string;
  onAction: () => void;
  onDone: () => void;
}

function useKeyboardInset() {
  const [inset, setInset] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const update = () => setInset(Math.max(0, window.innerHeight - (vv.height + vv.offsetTop)));
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, []);
  return inset;
}

export function UndoToast({ name, text, actionLabel, onAction, onDone }: UndoToastProps) {
  const inset = useKeyboardInset();

  useEffect(() => {
    const timer = setTimeout(onDone, UNDO_TOAST_MS);
    return () => clearTimeout(timer);
  }, [onDone]);

  return (
    <div
      role="status"
      className="fixed inset-x-3 z-10 mx-auto flex max-w-xl animate-[rise-in_200ms_cubic-bezier(0.2,0.8,0.2,1)] items-center gap-2.5 overflow-hidden rounded-2xl bg-ink py-1.5 pr-1.5 pl-4 text-paper shadow-[0_10px_24px_rgba(30,34,51,0.3)] motion-reduce:animate-none"
      style={{ bottom: inset + 16 }}
    >
      <span className="min-w-0 flex-1 truncate text-[15px]">
        <b className="font-semibold">{name}</b> {text}
      </span>
      <button
        type="button"
        onPointerDown={(e) => e.preventDefault()}
        onClick={onAction}
        className="min-h-11 shrink-0 rounded-xl bg-paper/15 px-3.5 text-sm font-semibold"
      >
        {actionLabel}
      </button>
      {/* 남은 시간 막대 — 사라질 때까지 줄어든다 (5000ms = UNDO_TOAST_MS, 클래스라 상수를 못 씀) */}
      <span
        aria-hidden
        className="absolute bottom-0 left-0 h-[3px] w-full origin-left animate-[toast-timer_5000ms_linear_forwards] bg-stamp motion-reduce:animate-none"
      />
    </div>
  );
}
