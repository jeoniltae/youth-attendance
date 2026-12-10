// 메인 이름 검색 — 초성·부분 일치 매칭, 정렬, 소속 라벨 (순수 함수, node 검사 스크립트에서도 실행)

import type { TopGroup } from "@/lib/group-members";

const CHOSEONG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const SYLLABLE_START = 0xac00;
const SYLLABLE_COUNT = 11172;

function syllableIndex(ch: string): number {
  const code = ch.charCodeAt(0) - SYLLABLE_START;
  return code >= 0 && code < SYLLABLE_COUNT ? code : -1;
}

function charMatches(q: string, n: string, isLast: boolean): boolean {
  const ni = syllableIndex(n);
  if (CHOSEONG.includes(q)) return ni >= 0 && CHOSEONG[Math.floor(ni / 588)] === q;
  const qi = syllableIndex(q);
  // 입력 중인 마지막 글자(받침 없음)는 초성+중성만 비교 — "김미" 입력 중에도 "김민지"가 남도록
  if (isLast && qi >= 0 && qi % 28 === 0) return ni >= 0 && Math.floor(ni / 28) === Math.floor(qi / 28);
  return q === n;
}

/** 검색어를 비교용으로 정리 (공백 제거) */
export function normalizeQuery(query: string): string {
  return query.replace(/\s/g, "");
}

/** 이름에서 검색어가 처음 맞는 위치(공백 제거한 이름 기준), 없으면 -1 */
export function matchName(name: string, query: string): number {
  const q = normalizeQuery(query);
  const n = name.replace(/\s/g, "");
  if (!q) return -1;
  for (let i = 0; i + q.length <= n.length; i++) {
    let ok = true;
    for (let j = 0; j < q.length && ok; j++) {
      ok = charMatches(q[j], n[i + j], j === q.length - 1);
    }
    if (ok) return i;
  }
  return -1;
}

export type SearchVariant = TopGroup["variant"];

export interface SearchItem {
  id: string;
  name: string;
  /** "1학년 2반" · "선생님 · 총무팀" · "새친구" · "확인 필요" */
  where: string;
  variant: SearchVariant;
  /** 메인 목록 순서(학년 → 선생님 → 새친구 → 확인 필요) — 같은 이름 정렬용 */
  order: number;
}

export interface SearchResult extends SearchItem {
  /** 강조용으로 나눈 이름 (공백 제거한 이름 기준) */
  pre: string;
  hit: string;
  post: string;
}

function whereOf(group: TopGroup, subLabel?: string): string {
  if (group.variant === "grade" && subLabel) {
    // 반 라벨은 "1-2반" 형태 — 검색 결과에선 "1학년 2반"으로 읽기 쉽게
    const cls = subLabel.slice(subLabel.indexOf("-") + 1);
    return `${group.label} ${cls}`;
  }
  if (group.variant === "teacher" && subLabel) return `${group.label} · ${subLabel}`;
  return group.label;
}

/** 메인 그룹을 검색 대상 목록으로 펼친다 (메인과 같은 순서) */
export function toSearchItems(groups: TopGroup[]): SearchItem[] {
  const items: SearchItem[] = [];
  for (const group of groups) {
    const parts = group.subGroups
      ? group.subGroups.map((sg) => ({ label: sg.label, members: sg.members }))
      : [{ label: undefined, members: group.members ?? [] }];
    for (const part of parts) {
      for (const m of part.members) {
        items.push({ id: m.id, name: m.name, where: whereOf(group, part.label), variant: group.variant, order: items.length });
      }
    }
  }
  return items;
}

/** 검색 결과 — 앞부분 일치 우선, 그다음 가나다, 같은 이름은 메인 목록 순서 */
export function searchMembers(items: SearchItem[], query: string): SearchResult[] {
  const q = normalizeQuery(query);
  if (!q) return [];
  return items
    .map((item) => ({ item, at: matchName(item.name, q) }))
    .filter((x) => x.at >= 0)
    .sort(
      (a, b) =>
        Number(a.at !== 0) - Number(b.at !== 0) ||
        a.item.name.localeCompare(b.item.name, "ko") ||
        a.item.order - b.item.order,
    )
    .map(({ item, at }) => {
      const n = item.name.replace(/\s/g, "");
      return { ...item, pre: n.slice(0, at), hit: n.slice(at, at + q.length), post: n.slice(at + q.length) };
    });
}
