// 메인 이름 검색 전체 화면 오버레이 — 항상 DOM에 두고 닫힌 상태는 잘라 숨김(clip-path)
//
// iOS는 사용자의 탭 처리 안에서 focus()한 입력칸에만 키보드를 연다. 그래서 오버레이를
// 미리 마운트해 두고, open()이 같은 동기 흐름 안에서 inert를 풀고 입력칸에 포커스한다.
// 닫힌 상태는 pointer-events:none + inert — 투명하게만 두면 보이지 않는 본문이 메인 탭을 가로챈다.

"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import { ChevronLeft, Search, X } from "lucide-react";
import type { Session } from "@/types";

export interface SearchOverlayHandle {
  /** 탭 처리 안에서 호출해야 iOS 키보드가 뜬다. from = 누른 요소(열림 시작 모양) */
  open: (from: HTMLElement) => void;
}

interface SearchOverlayProps {
  ref?: Ref<SearchOverlayHandle>;
  session: Session;
  attended: number;
  total: number;
}

const CLOSED_CLIP = "inset(0px 0px 100% 0px)";
const OPEN_CLIP = "inset(0px 0px 0px 0px round 0px)";

export function SearchOverlay({ ref, session, attended, total }: SearchOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");

  useImperativeHandle(ref, () => ({
    open: () => {
      const root = rootRef.current;
      const input = inputRef.current;
      if (!root || !input) return;
      // 렌더를 기다리지 않고 바로 — 다음 렌더 뒤에 포커스하면 iOS에서 키보드가 안 뜰 수 있다
      root.inert = false;
      input.focus({ preventScroll: true });
      setOpen(true);
    },
  }));

  // 열려 있는 동안 메인(배경) 스크롤 잠금 — 스크롤 위치는 건드리지 않는다
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, [open]);

  function close() {
    inputRef.current?.blur();
    setOpen(false);
    setQuery("");
  }

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="이름 검색"
      aria-hidden={!open}
      inert={!open}
      className={`fixed inset-0 z-50 flex flex-col gap-2.5 bg-paper px-3 pt-3 ${open ? "" : "pointer-events-none"}`}
      style={{ clipPath: open ? OPEN_CLIP : CLOSED_CLIP }}
    >
      <div className="mx-auto flex w-full max-w-3xl items-center gap-1.5">
        <button
          type="button"
          aria-label="검색 닫기"
          onClick={close}
          className="flex size-11 shrink-0 items-center justify-center rounded-full text-ink"
        >
          <ChevronLeft className="size-6" />
        </button>
        <label className="flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full border-[1.5px] border-stamp bg-white pr-1 pl-3.5 text-stamp">
          <Search className="size-5 shrink-0" />
          <input
            ref={inputRef}
            aria-label="이름 검색"
            placeholder="이름 · 초성 (ㅎㄱㄷ)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink/45"
          />
          {query && (
            <button
              type="button"
              aria-label="검색어 지우기"
              onPointerDown={(e) => e.preventDefault()}
              onClick={() => {
                setQuery("");
                inputRef.current?.focus();
              }}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink/8 text-ink"
            >
              <X className="size-4" strokeWidth={2.5} />
            </button>
          )}
        </label>
      </div>

      <div className="mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-1">
        <p className="text-sm font-semibold">
          <span className="text-ink/60">{session} 예배 · 출석</span>{" "}
          <span className="font-display tabular-nums">
            {attended} / {total}
          </span>
        </p>
      </div>

      <div className="mx-auto w-full max-w-3xl flex-1 overflow-y-auto overscroll-contain pb-24">
        <p className="px-4 pt-14 text-center text-[15px] font-semibold">
          이름이나 초성을 입력하세요
          <br />
          <span className="text-sm font-normal text-ink/65">예: ㅎㄱㄷ · 홍ㄱ · 길동</span>
        </p>
      </div>
    </div>
  );
}
