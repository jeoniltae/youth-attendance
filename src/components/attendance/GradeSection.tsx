// 학년/교사/새친구 등 상위 그룹과 하위 그룹(반/팀)을 렌더링

import { MemberCard } from "./MemberCard";
import { allMembers, countMembers, type TopGroup } from "@/lib/group-members";

interface GradeSectionProps {
  group: TopGroup;
  attendedIds: Set<string>;
  /** true면 지난 예배 조회 중 — 카드 탭을 막고 잠금 표시 */
  locked?: boolean;
  onToggle: (id: string) => void;
}

const HEADER_COLOR: Record<TopGroup["variant"], string> = {
  grade: "text-ink",
  teacher: "text-teal",
  newFamily: "text-gold",
  incomplete: "text-celebrate",
};

const BAR_COLOR: Record<TopGroup["variant"], string> = {
  grade: "bg-ink",
  teacher: "bg-teal",
  newFamily: "bg-gold",
  incomplete: "bg-celebrate",
};

const CARD_VARIANT: Record<
  TopGroup["variant"],
  "default" | "teacher" | "newFamily"
> = {
  grade: "default",
  teacher: "teacher",
  newFamily: "newFamily",
  incomplete: "default",
};

const CHIP = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold";
// 시안 B4 라벨 분리: 왼쪽 역할 칸만 칠하고 이름은 흰 바탕. 칸 사이 공백은 화면엔 안 보이고 텍스트("담임 홍길동")에만 남는다
const SPLIT = "inline-flex items-stretch overflow-hidden rounded-full border-[1.5px] text-xs font-semibold text-ink";

// 반 머리 담임·부담임 칩 — 담임 채움, 부담임 테두리, 부담임이 없으면 점선. 둘 다 없으면 그리지 않는다
function HomeroomChips({ head, sub }: { head: string[]; sub: string[] }) {
  if (head.length === 0 && sub.length === 0) return null;
  return (
    <>
      {head.map((name, i) => (
        <span key={`head-${i}`} className={`${SPLIT} border-ink`}>
          <span className="bg-ink px-1.5 py-px text-paper">담임</span>{" "}
          <span className="bg-white py-px pl-1.5 pr-2 font-bold">{name}</span>
        </span>
      ))}
      {sub.length > 0 ? (
        sub.map((name, i) => (
          <span key={`sub-${i}`} className={`${SPLIT} border-ink/50`}>
            <span className="bg-ink/12 px-1.5 py-px">부담임</span>{" "}
            <span className="bg-white py-px pl-1.5 pr-2 font-bold">{name}</span>
          </span>
        ))
      ) : (
        <span className={`${CHIP} border-[1.5px] border-dashed border-ink/30 py-px font-normal text-ink/60`}>
          부담임 없음
        </span>
      )}
    </>
  );
}

export function GradeSection({
  group,
  attendedIds,
  locked = false,
  onToggle,
}: GradeSectionProps) {
  const total = countMembers(group);
  const attended = allMembers(group).filter((m) =>
    attendedIds.has(m.id),
  ).length;
  const ratio = total === 0 ? 0 : Math.round((attended / total) * 100);
  const cardVariant = CARD_VARIANT[group.variant];

  return (
    <section
      className="rounded-2xl border-[1.5px] border-ink/12 bg-paper-deep p-4 shadow-[0_3px_0_rgba(30,34,51,0.06)] sm:p-5"
    >
      <div className="flex items-center justify-between">
        <h2
          className={`font-display text-xl font-bold ${HEADER_COLOR[group.variant]}`}
        >
          {group.label}
        </h2>
        <span className="font-display text-sm tabular-nums text-ink/40">
          {attended} / {total}
        </span>
      </div>
      <div className="mt-2 h-[3px] w-full overflow-hidden rounded-full bg-ink/8">
        <div
          className={`h-full rounded-full transition-all duration-500 ${BAR_COLOR[group.variant]}`}
          style={{ width: `${ratio}%` }}
        />
      </div>

      {group.subGroups && (
        <div className="mt-4 flex flex-col gap-4">
          {group.subGroups.map((sub) => {
            const subAttended = sub.members.filter((m) =>
              attendedIds.has(m.id),
            ).length;
            return (
              <div key={sub.key}>
                <div className="flex items-start justify-between gap-2">
                  <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
                    <h3 className="mr-0.5 text-sm font-semibold text-ink/70">
                      {sub.label}
                    </h3>
                    {sub.homeroom ? <HomeroomChips {...sub.homeroom} /> : null}
                  </div>
                  <span className="mt-0.5 shrink-0 text-xs tabular-nums text-ink/40">
                    {subAttended} / {sub.members.length}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap gap-2.5">
                  {sub.members.map((m) => (
                    <MemberCard
                      key={m.id}
                      name={m.name}
                      attended={attendedIds.has(m.id)}
                      variant={cardVariant}
                      locked={locked}
                      onToggle={() => onToggle(m.id)}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {group.members && (
        <div className="mt-4 flex flex-wrap gap-2.5">
          {group.members.map((m) => (
            <MemberCard
              key={m.id}
              name={m.name}
              attended={attendedIds.has(m.id)}
              variant={cardVariant}
              locked={locked}
              onToggle={() => onToggle(m.id)}
            />
          ))}
        </div>
      )}
    </section>
  );
}
