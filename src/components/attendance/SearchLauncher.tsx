// 메인 이름 검색 열기 바 — 입력칸처럼 생긴 버튼, 터치 기기(pointer: coarse)에서만 보인다

import type { Ref } from "react";
import { Search } from "lucide-react";

interface SearchLauncherProps {
  onOpen: (from: HTMLElement) => void;
  ref?: Ref<HTMLButtonElement>;
}

export function SearchLauncher({ onOpen, ref }: SearchLauncherProps) {
  return (
    <button
      ref={ref}
      type="button"
      aria-label="이름 검색 열기"
      onClick={(e) => onOpen(e.currentTarget)}
      className="hidden h-12 w-full items-center gap-2.5 rounded-full border-[1.5px] border-ink/25 bg-white px-4 text-left text-base text-ink/60 pointer-coarse:flex"
    >
      <Search className="size-5 shrink-0" />
      <span className="flex-1">이름 검색</span>
      <span className="rounded-full bg-ink/7 px-2 py-0.5 text-xs">초성 가능</span>
    </button>
  );
}
