// 학생·교사 ID 만들기 — 앱 등록과 새해 시트 준비 스크립트(--fill-ids)가 같은 규칙을 쓰도록 순수 함수로 둔다
//
// Node 스크립트가 이 파일을 바로 불러오므로 다른 파일을 import하지 않는다.
// 연도는 부르는 쪽이 정한다 — 앱은 한국 시간 올해(kstYear), 스크립트는 준비하는 시트의 연도.
// 이월 학생은 지난해 ID를 그대로 쓰므로, 같은 시트 안에 다른 해 접두어의 ID가 섞여 있어도 된다.

function nextSequence(prefix: string, allRows: Record<string, string>[]): string {
  const existing = allRows
    .filter((r) => r.ID?.startsWith(prefix))
    .map((r) => parseInt(r.ID.slice(prefix.length), 10))
    .filter((n) => !isNaN(n));
  const nextSeq = existing.length === 0 ? 1 : Math.max(...existing) + 1;
  return `${prefix}${String(nextSeq).padStart(3, '0')}`;
}

// 연도-학년-반-순번(3자리). 반이 비면 0 — 예: 2027-1-0-001
export function generateStudentId(
  year: number,
  grade: string,
  cls: string,
  allRows: Record<string, string>[],
): string {
  return nextSequence(`${year}-${grade}-${cls || '0'}-`, allRows);
}

// T-연도-순번(3자리)
export function generateTeacherId(year: number, allRows: Record<string, string>[]): string {
  return nextSequence(`T-${year}-`, allRows);
}
