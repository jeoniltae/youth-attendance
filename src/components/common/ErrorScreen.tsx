// 404·오류 화면 공용 레이아웃 — 양 일러스트 카드 + 문구 + 버튼. 모바일은 한 단, lg부터 두 단
// 훅이 없는 표시 전용이라 서버(not-found)·클라이언트(error) 양쪽에서 쓴다. 데이터 호출을 넣지 않는다(공개 화면)

import type { ReactNode } from "react";
import { LostSheep } from "./LostSheep";

/** 버튼 모양 — 링크(`Link`·`a`)와 `button`에 같이 쓴다 */
export const errorActionPrimary =
  "flex min-h-[50px] flex-1 items-center justify-center gap-1.5 rounded-full bg-ink text-[15px] font-semibold text-paper hover:bg-ink/85";
export const errorActionSecondary =
  "flex min-h-[50px] flex-1 items-center justify-center gap-1.5 rounded-full border-[1.5px] border-ink/25 text-[15px] font-semibold text-ink/80 hover:border-ink/45 hover:text-ink";

// 카드 배경 — viewBox가 카드 비율(350:380)과 같아 양의 % 위치가 어느 폭에서나 맞는다
function Scenery({ mood }: { mood: "lost" | "asleep" }) {
  return (
    <svg viewBox="0 0 350 380" aria-hidden="true" className="absolute inset-0 size-full">
      <ellipse cx="175" cy="352" rx="210" ry="40" className="fill-teal/20" />
      {mood === "lost" ? (
        <>
          <path
            d="M-10 330 C 60 300, 90 360, 160 320 S 280 250, 360 280"
            fill="none"
            strokeWidth="3"
            strokeDasharray="2 12"
            strokeLinecap="round"
            className="stroke-ink/25"
          />
          <g strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" className="fill-paper stroke-ink">
            <path d="M282 330V150" />
            <path d="M250 160h70l12 14-12 14h-70z" />
            <path d="M312 200h-70l-12 14 12 14h70z" />
          </g>
          <text x="266" y="179" fontSize="15" fontWeight="700" className="fill-ink font-display">출석</text>
          <text x="262" y="219" fontSize="15" fontWeight="700" className="fill-ink font-display">안내</text>
          <text x="28" y="70" fontSize="64" className="fill-ink/10 font-clock">404</text>
        </>
      ) : (
        <>
          <g fill="none" strokeWidth="2.5" strokeLinecap="round" className="stroke-ink/35">
            <path d="M60 110c20-14 40-14 60 0" />
            <path d="M230 90c16-10 32-10 48 0" />
          </g>
          <g className="fill-stamp font-clock">
            <text x="236" y="140" fontSize="30">z</text>
            <text x="258" y="114" fontSize="22">z</text>
            <text x="274" y="94" fontSize="16">z</text>
          </g>
        </>
      )}
    </svg>
  );
}

export function ErrorScreen({
  mood,
  code,
  label,
  title,
  description,
  errorId,
  actions,
}: {
  mood: "lost" | "asleep";
  code: string;
  label: string;
  title: string;
  description: string;
  errorId?: string;
  actions: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-[440px] flex-col justify-center gap-7 px-5 py-8 lg:grid lg:max-w-[880px] lg:grid-cols-2 lg:items-center lg:gap-14">
      <div className="relative aspect-[350/380] w-full overflow-hidden rounded-[28px] bg-paper-deep animate-[rise-in_0.5s_ease-out_both] motion-reduce:animate-none">
        <Scenery mood={mood} />
        {mood === "lost" ? (
          <LostSheep mood="lost" className="absolute left-[7%] top-[37%] w-[66%]" />
        ) : (
          <LostSheep mood="asleep" className="absolute left-[14%] top-[46%] w-[71%]" />
        )}
      </div>
      <div className="flex flex-col gap-7 animate-[rise-in_0.5s_ease-out_0.08s_both] motion-reduce:animate-none">
        <div className="flex flex-col gap-2.5 px-1.5">
          {/* 시계 글꼴은 라틴 글자만 있어 영문·숫자(code)에만 쓰고, 한글(label)은 본문 글꼴·기본 자간 */}
          <p className="text-[13px] text-ink/70">
            <span className="font-clock tracking-[2px]">{code}</span> · {label}
          </p>
          <h1 className="font-display text-[28px] font-bold leading-tight text-ink lg:text-[34px]">{title}</h1>
          <p className="text-[15px] leading-relaxed text-ink/70">{description}</p>
          {/* digest는 서버 로그와 맞춰 볼 추적용 해시라 오류 내용이 드러나지 않는다(서버에서 난 오류에만 있음) */}
          {errorId && <p className="font-clock text-[12px] tracking-[1px] text-ink/50">오류 코드 {errorId}</p>}
        </div>
        <div className="flex gap-2.5">{actions}</div>
      </div>
    </main>
  );
}
