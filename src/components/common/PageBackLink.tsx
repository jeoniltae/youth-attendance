// 화면 왼쪽 위 돌아가기 버튼 — 휴대폰은 동그란 ←, sm(640px)부터 글자가 있는 알약형. 부모에 relative가 있어야 한다

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

export function PageBackLink({
  href,
  label,
  className,
}: {
  href: string;
  /** 돌아갈 화면 이름 — 휴대폰에서는 글자가 숨으므로 스크린리더용 이름에도 쓴다 */
  label: string;
  className?: string;
}) {
  return (
    <Link
      href={href}
      aria-label={`${label}로 돌아가기`}
      className={cn(
        "absolute left-0 max-[359px]:-left-2 top-1/2 z-10 flex size-11 -translate-y-1/2 items-center justify-center gap-1.5 rounded-full bg-ink text-sm font-semibold whitespace-nowrap text-paper hover:bg-ink/85 sm:size-auto sm:px-3.5 sm:py-2",
        className,
      )}
    >
      <ArrowLeft className="size-4 sm:size-3.5" />
      <span className="hidden sm:inline">{label}</span>
    </Link>
  );
}
