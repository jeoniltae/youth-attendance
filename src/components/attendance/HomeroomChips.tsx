// 반 머리 담임·부담임 칩과 새친구 담당 칩 — 메인 출석부와 /members가 함께 쓴다

const CHIP = "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold";
// 시안 B4 라벨 분리: 왼쪽 역할 칸만 칠하고 이름은 흰 바탕. 칸 사이 공백은 화면엔 안 보이고 텍스트("담임 홍길동")에만 남는다
const SPLIT = "inline-flex items-stretch overflow-hidden rounded-full border-[1.5px] text-xs font-semibold text-ink";

// 담임 채움, 부담임 테두리, 부담임이 없으면 점선. 둘 다 없으면 그리지 않는다
export function HomeroomChips({ head, sub }: { head: string[]; sub: string[] }) {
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

// 새친구 섹션 머리 담당 칩 — 같은 라벨 분리형, 새친구 섹션 색(gold). 담당이 없으면 그리지 않는다
export function NewFamilyTeacherChips({ names }: { names: string[] }) {
  return names.map((name, i) => (
    <span key={`nf-${i}`} className={`${SPLIT} border-gold`}>
      <span className="bg-gold px-1.5 py-px text-paper">담당</span>{" "}
      <span className="bg-white py-px pl-1.5 pr-2 font-bold">{name}</span>
    </span>
  ));
}
