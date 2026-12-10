// 떠 있는 이름 검색 버튼 — 열기 바가 화면 위로 사라졌을 때만 오른쪽 아래(맨 위로 버튼 위)에 보인다 (터치 기기 전용)

"use client";

import { useEffect, useState, type RefObject } from "react";
import { Search } from "lucide-react";

interface SearchFabProps {
  /** 본문의 열기 바를 감싼 요소 — 이 요소가 화면 위로 벗어났을 때만 버튼이 뜬다 */
  anchorRef: RefObject<HTMLElement | null>;
  onOpen: (from: HTMLElement) => void;
}

export function SearchFab({ anchorRef, onOpen }: SearchFabProps) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const el = anchorRef.current;
    if (!el) return;
    const observer = new IntersectionObserver(([entry]) => {
      setVisible(!entry.isIntersecting && entry.boundingClientRect.top < 0);
    });
    observer.observe(el);
    return () => observer.disconnect();
  }, [anchorRef]);

  return (
    <button
      type="button"
      aria-label="이름 검색"
      aria-hidden={!visible}
      tabIndex={visible ? 0 : -1}
      onClick={(e) => onOpen(e.currentTarget)}
      className={`fixed right-4 bottom-20 z-30 hidden size-11 items-center justify-center rounded-full bg-teal text-paper shadow-[0_8px_20px_rgba(30,34,51,0.28)] transition-all duration-300 ease-out pointer-coarse:flex sm:right-8 sm:bottom-23 ${
        visible ? "translate-y-0 opacity-100" : "pointer-events-none translate-y-3 opacity-0"
      }`}
    >
      <Search className="size-5" strokeWidth={2.5} />
    </button>
  );
}
