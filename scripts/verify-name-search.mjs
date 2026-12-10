// 메인 이름 검색 매칭·정렬·소속 라벨 검사 (시트 접근 없음)
// 실행: node scripts/verify-name-search.mjs

import assert from 'node:assert/strict';
import { matchName, searchMembers, toSearchItems } from '../src/lib/name-search.ts';

// 매칭 — 완성 글자·초성·섞기·공백·입력 중간 글자
assert.equal(matchName('홍길동', 'ㅎㄱㄷ'), 0);
assert.equal(matchName('홍길동', '홍ㄱ'), 0);
assert.equal(matchName('홍길동', '길동'), 1);
assert.equal(matchName('홍길동', 'ㄱㄷ'), 1);
assert.equal(matchName('이영희', '이 영희'), 0);
assert.equal(matchName('김민지', '김미'), 0); // 입력 중 "민"의 중간 상태
assert.equal(matchName('김민지', '김ㅁ'), 0);
assert.equal(matchName('김민지', '김마'), -1); // 중성이 다르면 안 맞음
assert.equal(matchName('김민지', '미지'), -1); // 마지막 글자가 아닌 "미"는 그대로 비교
assert.equal(matchName('홍길동', 'ㅋㅋ'), -1);
assert.equal(matchName('홍길동', ''), -1);
assert.equal(matchName('홍길동', '   '), -1);
assert.equal(matchName('장예린', 'ㅈㄹ'), -1); // 연속 일치만
assert.equal(matchName('장예린', 'ㅈㅇㄹ'), 0);
// 키보드가 다음 글자의 첫소리를 잠시 받침으로 붙인 상태 ("이민" → "임", "김미나" → "김민", "달기" → "닭")
assert.equal(matchName('이민수', '임'), 0);
assert.equal(matchName('김미나', '김민'), 0);
assert.equal(matchName('박달기', '박닭'), 0);
assert.equal(matchName('이수진', '임'), -1); // 다음 글자 초성이 받침과 다름
assert.equal(matchName('인민수', '임'), -1); // 이름 글자에 다른 받침이 있음
assert.equal(matchName('이민수', '임수'), -1); // 마지막 글자가 아니면 그대로 비교
assert.equal(matchName('이', '임'), -1); // 다음 글자 없음

// 검색 대상 — 메인 그룹 순서·소속 라벨
const groups = [
  {
    key: 'grade-1', label: '1학년', variant: 'grade',
    subGroups: [
      { key: 'g1c2', label: '1-2반', members: [{ id: 's1', name: '김민지' }, { id: 's2', name: '이영희' }] },
    ],
  },
  {
    key: 'grade-3', label: '3학년', variant: 'grade',
    subGroups: [{ key: 'g3c1', label: '3-1반', members: [{ id: 's3', name: '김민준' }] }],
  },
  {
    key: 'teachers', label: '선생님', variant: 'teacher',
    subGroups: [{ key: 't1', label: '총무팀', members: [{ id: 't1', name: '강민서' }] }],
  },
  { key: 'new-family', label: '새친구', variant: 'newFamily', members: [{ id: 'n1', name: '이영희' }] },
  { key: 'incomplete', label: '확인 필요', variant: 'incomplete', members: [{ id: 'x1', name: '홍길동' }] },
];
const items = toSearchItems(groups);
assert.deepEqual(
  items.map((i) => [i.id, i.where, i.variant]),
  [
    ['s1', '1학년 2반', 'grade'],
    ['s2', '1학년 2반', 'grade'],
    ['s3', '3학년 1반', 'grade'],
    ['t1', '선생님 · 총무팀', 'teacher'],
    ['n1', '새친구', 'newFamily'],
    ['x1', '확인 필요', 'incomplete'],
  ],
);

// 정렬 — 모두 앞부분 일치면 가나다
assert.deepEqual(searchMembers(items, 'ㄱㅁ').map((r) => r.name), ['강민서', '김민준', '김민지']);
// 같은 이름은 메인 목록 순서(학년 → 새친구)
assert.deepEqual(searchMembers(items, '이영').map((r) => r.id), ['s2', 'n1']);
// 앞부분 일치가 중간 일치보다 먼저
const mixed = toSearchItems([
  { key: 'g', label: '2학년', variant: 'grade', subGroups: [{ key: 'c', label: '2-1반', members: [{ id: 'a', name: '가민수' }, { id: 'b', name: '민수아' }] }] },
]);
assert.deepEqual(searchMembers(mixed, '민수').map((r) => r.id), ['b', 'a']);

// 강조 위치
const [r] = searchMembers(items, '민지');
assert.deepEqual([r.pre, r.hit, r.post], ['김', '민지', '']);
const [r2] = searchMembers(items, 'ㅎㄱ');
assert.deepEqual([r2.pre, r2.hit, r2.post], ['', '홍길', '동']);

// 빈 검색어는 결과 없음
assert.deepEqual(searchMembers(items, ''), []);

console.log('verify-name-search: 모든 검사 통과');
