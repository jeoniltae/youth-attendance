// 404·오류 화면의 양 캐릭터 — 직접 그린 SVG, lost는 두리번거리는 양·asleep은 엎드려 잠든 양

import { cn } from "@/lib/utils";

const WOOL_LOST = [
  [40, 58, 15.3],
  [56, 48, 16.3],
  [73, 52, 15.3],
  [72, 66, 14.3],
  [54, 70, 15.3],
  [38, 70, 13.3],
] as const;

const WOOL_ASLEEP = [
  [38, 58, 15.3],
  [56, 48, 16.3],
  [76, 50, 15.3],
  [90, 62, 13.3],
  [60, 68, 15.3],
  [34, 70, 12.3],
] as const;

// 털 뭉치 — 잉크색 원을 조금 크게 깔고 종이색 원을 덮어, 합친 모양의 바깥선만 남긴다
function Wool({ circles }: { circles: readonly (readonly [number, number, number])[] }) {
  return (
    <>
      <g className="fill-ink">
        {circles.map(([cx, cy, r]) => (
          <circle key={`o${cx}-${cy}`} cx={cx} cy={cy} r={r + 1.7} />
        ))}
      </g>
      <g className="fill-paper">
        {circles.map(([cx, cy, r]) => (
          <circle key={`i${cx}-${cy}`} cx={cx} cy={cy} r={r} />
        ))}
      </g>
    </>
  );
}

export function LostSheep({ mood, className }: { mood: "lost" | "asleep"; className?: string }) {
  if (mood === "asleep") {
    return (
      <svg viewBox="0 0 140 90" role="img" aria-label="풀밭에 엎드려 잠든 양" className={cn("h-auto", className)}>
        <Wool circles={WOOL_ASLEEP} />
        <ellipse cx="108" cy="70" rx="14" ry="12" className="fill-ink" />
        <ellipse cx="120" cy="62" rx="6" ry="3" transform="rotate(30 120 62)" className="fill-ink" />
        <path d="M100 69q3 2.5 6 0M110 69q3 2.5 6 0" fill="none" strokeWidth="1.6" strokeLinecap="round" className="stroke-paper" />
        <ellipse cx="101" cy="75" rx="2.4" ry="1.4" className="fill-celebrate" />
        <ellipse cx="116" cy="75" rx="2.4" ry="1.4" className="fill-celebrate" />
        <circle cx="104" cy="58" r="4.5" strokeWidth="1.7" className="fill-paper stroke-ink" />
        <circle cx="111" cy="58" r="4" strokeWidth="1.7" className="fill-paper stroke-ink" />
        <g className="fill-ink">
          <rect x="40" y="80" width="12" height="5" rx="2.5" />
          <rect x="70" y="81" width="12" height="5" rx="2.5" />
        </g>
      </svg>
    );
  }

  return (
    <svg viewBox="0 0 120 100" role="img" aria-label="길을 잃고 두리번거리는 양" className={cn("h-auto", className)}>
      <Wool circles={WOOL_LOST} />
      <g className="fill-ink">
        <rect x="42" y="80" width="5" height="15" rx="2.5" />
        <rect x="52" y="81" width="5" height="15" rx="2.5" />
        <rect x="62" y="80" width="5" height="15" rx="2.5" />
        <rect x="71" y="79" width="5" height="15" rx="2.5" />
      </g>
      <g transform="rotate(10 92 52)">
        <ellipse cx="92" cy="54" rx="13" ry="15" className="fill-ink" />
        <ellipse cx="104" cy="47" rx="6" ry="3.2" className="fill-ink" />
        <circle cx="89" cy="52" r="2.6" className="fill-paper" />
        <circle cx="97" cy="52" r="2.6" className="fill-paper" />
        <circle cx="89.8" cy="51.5" r="1.1" className="fill-ink" />
        <circle cx="97.8" cy="51.5" r="1.1" className="fill-ink" />
        <ellipse cx="86" cy="60" rx="2.6" ry="1.5" className="fill-celebrate" />
        <ellipse cx="99" cy="60" rx="2.6" ry="1.5" className="fill-celebrate" />
        <circle cx="89" cy="40" r="5" strokeWidth="1.7" className="fill-paper stroke-ink" />
        <circle cx="96" cy="41" r="4.5" strokeWidth="1.7" className="fill-paper stroke-ink" />
      </g>
      <text x="104" y="26" fontSize="16" fontWeight="700" className="fill-stamp font-display">?</text>
      <text x="112" y="16" fontSize="11" fontWeight="700" className="fill-stamp font-display">?</text>
    </svg>
  );
}
