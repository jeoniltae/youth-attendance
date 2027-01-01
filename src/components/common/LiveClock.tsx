"use client";
// 현재 시각을 초 단위로 보여주는 시계 — 바늘 시계 + 날짜(children) + 24시간제 시:분·초(NumberFlow 자릿수 애니메이션).
// Header 전체가 매초 재렌더되지 않도록 시계 상태를 이 컴포넌트 안에 격리한다.

import { useEffect, useState } from "react";
import NumberFlow, { NumberFlowGroup } from "@number-flow/react";
import { getTodayInSeoul } from "@/lib/date";

const TWO_DIGITS = { minimumIntegerDigits: 2 } as const;
// 매초 갱신되므로 다음 틱 전에 끝나도록 기본값보다 짧게
const TIMING: EffectTiming = { duration: 300, easing: "ease-out" };

const TICKS = Array.from({ length: 12 }, (_, i) => i);
const NUMERALS = [
  { label: "12", x: 25, y: 12.3 },
  { label: "3", x: 42.5, y: 28.6 },
  { label: "6", x: 25, y: 45 },
  { label: "9", x: 7.5, y: 28.6 },
];

interface LiveClockProps {
  /** 시각 윗줄 — 날짜 */
  children: React.ReactNode;
  /** 큰 바늘 시계(sm 이상)에만 붙는 클래스 — 헤더가 좁은 구간에서 숨길 때 쓴다 */
  dialClassName?: string;
}

export function LiveClock({ children, dialClassName = "" }: LiveClockProps) {
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(getTodayInSeoul());
    const id = setInterval(() => setNow(getTodayInSeoul()), 1000);
    return () => clearInterval(id);
  }, []);

  return (
    <div className="flex items-center gap-1.5 min-[375px]:gap-2 sm:gap-3">
      {/* 모바일은 시계가 작아 숫자가 빽빽하므로 눈금만. 375px 미만은 헤더 점선에 붙지 않게 더 줄인다 */}
      <ClockDial now={now} className="size-[34px] min-[375px]:size-[38px] sm:hidden" />
      <ClockDial now={now} numbered className={`hidden size-[54px] sm:block ${dialClassName}`} />
      <div className="flex flex-col">
        {children}
        {/* 서버 렌더 시각과 달라 hydration 불일치가 나므로 시각은 마운트 후부터 표시 — 줄 높이는 미리 잡아 둔다 */}
        <span className="flex h-6 items-baseline gap-[5px] text-[16px] font-semibold leading-6 tabular-nums text-ink sm:text-[18px]">
          {now && (
            <NumberFlowGroup>
              <span className="inline-flex items-baseline">
                <ClockDigits value={now.getHours()} />
                <span>:</span>
                <ClockDigits value={now.getMinutes()} />
              </span>
              <span className="text-[13px] font-medium text-ink/72">
                <ClockDigits value={now.getSeconds()} />
              </span>
            </NumberFlowGroup>
          )}
        </span>
      </div>
    </div>
  );
}

function ClockDigits({ value }: { value: number }) {
  return (
    <NumberFlow
      value={value}
      format={TWO_DIGITS}
      trend={1} // 59→00 순간에도 역방향(아래로)으로 굴러가지 않도록 항상 증가 방향 고정
      transformTiming={TIMING}
      spinTiming={TIMING}
    />
  );
}

/** 바늘 시계 — 옆에 같은 시각이 글자로 있어 스크린리더에는 숨긴다. numbered면 12·3·6·9를 숫자로 쓴다 */
function ClockDial({
  now,
  numbered = false,
  className,
}: {
  now: Date | null;
  numbered?: boolean;
  className: string;
}) {
  const turn = (degrees: number) => `rotate(${degrees} 25 25)`;

  return (
    <svg data-clock aria-hidden viewBox="0 0 50 50" className={`shrink-0 ${className}`}>
      <circle cx="25" cy="25" r="23.5" strokeWidth="2" className="fill-paper stroke-ink" />
      {TICKS.filter((i) => !numbered || i % 3 !== 0).map((i) => (
        <line
          key={i}
          x1="25"
          y1="4.5"
          x2="25"
          y2={i % 3 === 0 ? 8.5 : 6.5}
          strokeWidth="1.5"
          transform={turn(i * 30)}
          className={i % 3 === 0 ? "stroke-ink/80" : "stroke-ink/40"}
        />
      ))}
      {numbered &&
        NUMERALS.map(({ label, x, y }) => (
          <text
            key={label}
            x={x}
            y={y}
            textAnchor="middle"
            fontSize="10"
            letterSpacing="-0.3"
            className="fill-ink font-semibold"
          >
            {label}
          </text>
        ))}
      {now && (
        <g strokeLinecap="round">
          {/* 숫자가 있으면 덜 가리도록 시침·분침을 줄인다 */}
          <line
            x1="25"
            y1="25"
            x2="25"
            y2={numbered ? 17 : 14.5}
            strokeWidth={numbered ? 2.8 : 3}
            transform={turn((now.getHours() % 12) * 30 + now.getMinutes() / 2)}
            className="stroke-ink"
          />
          <line
            x1="25"
            y1="25"
            x2="25"
            y2={numbered ? 12.5 : 9}
            strokeWidth={numbered ? 2 : 2.2}
            transform={turn(now.getMinutes() * 6 + now.getSeconds() / 10)}
            className="stroke-ink"
          />
          <line
            x1="25"
            y1="30"
            x2="25"
            y2="7.5"
            strokeWidth="1.2"
            transform={turn(now.getSeconds() * 6)}
            className="stroke-stamp"
          />
        </g>
      )}
      <circle cx="25" cy="25" r="2.2" className="fill-stamp" />
    </svg>
  );
}
