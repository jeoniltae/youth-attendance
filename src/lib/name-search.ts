// 메인 이름 검색 — 초성·부분 일치 매칭, 정렬, 소속 라벨 (순수 함수, node 검사 스크립트에서도 실행)

import type { TopGroup } from "@/lib/group-members";
import type { RosterStudent } from "@/types";

const CHOSEONG = "ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ";
const SYLLABLE_START = 0xac00;
const SYLLABLE_COUNT = 11172;

function syllableIndex(ch: string): number {
  const code = ch.charCodeAt(0) - SYLLABLE_START;
  return code >= 0 && code < SYLLABLE_COUNT ? code : -1;
}

// 받침 → [이름 글자에 남을 받침, 다음 글자의 초성]. 키보드는 다음 글자의 첫소리를 잠시 받침으로 붙인다
// ("이민"을 치면 "임"을 거침, "달기"를 치면 "닭"을 거침)
const JONGSEONG = ["", "ㄱ", "ㄲ", "ㄱㅅ", "ㄴ", "ㄴㅈ", "ㄴㅎ", "ㄷ", "ㄹ", "ㄹㄱ", "ㄹㅁ", "ㄹㅂ", "ㄹㅅ", "ㄹㅌ", "ㄹㅍ", "ㄹㅎ", "ㅁ", "ㅂ", "ㅂㅅ", "ㅅ", "ㅆ", "ㅇ", "ㅈ", "ㅊ", "ㅋ", "ㅌ", "ㅍ", "ㅎ"];

/** 입력 중인 마지막 글자의 받침이 사실은 다음 글자의 초성일 때 — n·next는 이름의 그 글자와 다음 글자 */
function carriesToNext(q: string, n: string, next: string | undefined): boolean {
  const qi = syllableIndex(q);
  const ni = syllableIndex(n);
  const xi = next ? syllableIndex(next) : -1;
  if (qi < 0 || ni < 0 || xi < 0 || qi % 28 === 0) return false;
  if (Math.floor(ni / 28) !== Math.floor(qi / 28)) return false;
  const jong = JONGSEONG[qi % 28];
  const kept = jong.length === 2 ? jong[0] : "";
  return JONGSEONG[ni % 28] === kept && CHOSEONG[Math.floor(xi / 588)] === jong[jong.length - 1];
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
      const isLast = j === q.length - 1;
      ok = charMatches(q[j], n[i + j], isLast) || (isLast && carriesToNext(q[j], n[i + j], n[i + j + 1]));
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

/**
 * 메인 그룹을 검색 대상 목록으로 펼친다 (메인과 같은 순서).
 * 명단에서 뺀 장결자는 맨 뒤에 붙인다 — 학생도 보는 화면이라 장결 표시 없이 학년·반만 보여 준다
 */
export function toSearchItems(groups: TopGroup[], absentees: RosterStudent[] = []): SearchItem[] {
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
  for (const s of absentees) {
    const isGrade = s.grade !== "새친구";
    const where = isGrade ? `${s.grade}학년${s.class ? ` ${s.class}반` : ""}` : s.grade;
    items.push({ id: s.id, name: s.name, where, variant: isGrade ? "grade" : "newFamily", order: items.length });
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
