// 학생 비고(Notes) 수정용 순수 함수 — 시트에 접속하지 않는다.
// update-student-notes.mjs가 쓴다. 실제 학생 정보를 이 파일에 적지 않는다(public 저장소).

const norm = (v) => String(v ?? '').trim();
// "1학년"·"1" → "1", "3반"·"3" → "3"
const normNum = (v) => norm(v).replace(/(학년|반)$/, '').trim();

// rows: [{ rowNumber, ID, Session, Grade, Class, Name, Notes, ... }]
// target: { name, grade?, class?, session? } — name만 필수, 나머지는 주어졌을 때만 거른다
// 정확히 한 명일 때만 ok. 0명·여러 명이면 후보를 돌려준다(사람이 학년·반을 더 알려 주면 된다)
export function findStudent(rows, target) {
  const name = norm(target.name);
  if (!name) return { ok: false, reason: '이름이 비어 있음', candidates: [] };

  const byName = rows.filter((r) => norm(r.Name) === name);
  const matches = byName.filter(
    (r) =>
      (target.grade == null || norm(target.grade) === '' || normNum(r.Grade) === normNum(target.grade)) &&
      (target.class == null || norm(target.class) === '' || normNum(r.Class) === normNum(target.class)) &&
      (target.session == null || norm(target.session) === '' || norm(r.Session) === norm(target.session)),
  );

  if (matches.length === 1) return { ok: true, row: matches[0] };
  return {
    ok: false,
    reason: matches.length === 0 ? '일치하는 학생 없음' : `${matches.length}명이 일치함`,
    // 0명이면 같은 이름 전체를 후보로 보여 준다(반을 잘못 알고 있는 경우)
    candidates: (matches.length === 0 ? byName : matches).map(describe),
  };
}

export function describe(r) {
  return `${norm(r.Session) || '-'} ${norm(r.Grade) || '-'}학년 ${norm(r.Class) || '-'}반 ${norm(r.Name)} (ID ${norm(r.ID)})`;
}

// 입력 글(from·to·append)의 줄바꿈은 \n으로 맞춘다 — Windows 메모장 파일(CRLF)을 옮겨도
// 비고에 \r이 섞이지 않고, 여러 줄 from도 시트의 \n 비고와 맞는다
const lf = (v) => String(v ?? '').replace(/\r\n?/g, '\n');

// edit: { append?: string, replace?: [{ from, to }] } — replace를 먼저, append를 나중에 적용
// replace의 from은 모두 **원래 비고** 기준으로 정확히 한 번 있어야 하고 서로 겹치면 안 된다.
// 앞 replace가 넣은 글을 뒤 replace가 다시 고치지 않도록, 원래 비고의 위치에 한꺼번에 바꾼다
export function applyNoteEdit(before, edit) {
  const original = String(before ?? '');

  const spans = (edit.replace ?? [])
    .map(({ from, to }) => {
      const f = lf(from);
      if (!f) throw new Error('replace.from이 비어 있음');
      const count = original.split(f).length - 1;
      if (count !== 1) throw new Error(`고칠 문구가 기존 비고에 ${count}번 있음: "${f}"`);
      const start = original.indexOf(f);
      return { start, end: start + f.length, to: lf(to), from: f };
    })
    .sort((a, b) => a.start - b.start);
  for (let i = 1; i < spans.length; i++) {
    if (spans[i].start < spans[i - 1].end) {
      throw new Error(`고칠 문구가 서로 겹침: "${spans[i - 1].from}" / "${spans[i].from}"`);
    }
  }
  let after = original;
  for (const s of [...spans].reverse()) after = after.slice(0, s.start) + s.to + after.slice(s.end);

  const append = lf(edit.append).trim();
  if (append) {
    if (after.trim() === '') after = append;
    else after = after.endsWith('\n') ? after + append : `${after}\n${append}`;
  }

  if (after === original) throw new Error('바뀌는 내용이 없음 (append·replace 확인)');
  return after;
}

// 0-based 열 번호 → A, B, …, Z, AA …
export function columnLetter(index) {
  let n = index + 1;
  let s = '';
  while (n > 0) {
    const m = (n - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    n = Math.floor((n - 1) / 26);
  }
  return s;
}
