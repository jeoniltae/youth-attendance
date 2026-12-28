"use client";
// 사용 안내 페이지 — 출석 체크·확인, 출석현황, 생일자, 말씀노트, 학생 관리(등록·고치기·지우기·장결자·시상 명단) 사용법을 캡처와 함께 안내
// 교사 현황 보기는 개발 서버에서만 보인다(화면이 개발 서버 전용) — 조건을 상수로 빼면 운영 번들에 문구가 남아 사용 지점에 직접 쓴다
//
// 캡처는 guide/ 작업 폴더에서 가짜 데이터로 만들어 public/guide/로 복사한 완성본만 쓴다(guide/README.md).
// 교사용(session) 게이트 뒤에 두고, 게이트 통과 전에는 본문을 아예 그리지 않는다(AGENTS.md 인증 게이트 ⚠️).
//
// 단계가 40개가 넘어 모두 펼치면 스크롤이 지나치게 길다 → 절·작은 주제를 접힌 채로 시작하고, 대상별 카드·고정 내비·
// 주소 앵커(#id)가 필요한 절만 펼쳐 그 위치로 이동한다(docs/context-notes.md "사용 안내" 섹션).

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PublicGate } from "@/components/common/PublicGate";
import { GuideOpenContext, GuideSection, GuideSubSection, type GuideOpenState } from "@/components/guide/GuideSection";
import { GuideNavBar, GuideNavSide, type GuideNavItem } from "@/components/guide/GuideNav";
import { GuideStep, GuideSteps } from "@/components/guide/GuideStep";
import { GuideWarning } from "@/components/guide/GuideWarning";
import { GuideFaq, type FaqItem } from "@/components/guide/GuideFaq";
import { useAuthGate } from "@/hooks/useAuthGate";

const NAV: GuideNavItem[] = [
  { id: "check", label: "출석 체크" },
  { id: "confirm", label: "출석 확인" },
  { id: "search", label: "이름 검색" },
  { id: "history", label: "출석현황" },
  { id: "birthday", label: "생일자" },
  { id: "notes", label: "말씀노트 체크" },
  {
    id: "members",
    label: "학생 관리",
    children: [
      { id: "members-enter", label: "들어가기" },
      { id: "members-register", label: "등록하기" },
      { id: "members-edit", label: "정보 고치기" },
      { id: "members-attendance", label: "지난 출석 고치기" },
      { id: "members-delete", label: "지우기" },
      { id: "members-absentees", label: "장결자 관리" },
      ...(process.env.NODE_ENV === "development" ? [{ id: "members-teachers", label: "교사 현황 보기" }] : []),
      { id: "members-notes", label: "말씀노트 시상 명단" },
    ],
  },
  { id: "faq", label: "자주 묻는 것" },
];

const SECTION_IDS = NAV.map((n) => n.id);
// 작은 주제 id → 부모 절 id (작은 주제로 바로 갈 때 부모 절도 펼쳐야 한다)
const PARENT: Record<string, string> = Object.fromEntries(
  NAV.flatMap((n) => (n.children ?? []).map((c) => [c.id, n.id])),
);
const KNOWN_IDS = new Set([...SECTION_IDS, ...Object.keys(PARENT)]);
// 운영에서 빠진 항목 → 부모 절. 이미 공유된 링크(/guide#members-teachers)가 맨 위에서 아무 반응 없이 열리지 않게
const RETIRED_IDS: Record<string, string> = { "members-teachers": "members" };
// 작은 주제가 있는 절 id → 첫 작은 주제 id (내비·카드로 그 절에 가면 첫 주제까지 펼쳐 바로 읽을 수 있게)
const FIRST_CHILD: Record<string, string> = Object.fromEntries(
  NAV.filter((n) => n.children?.length).map((n) => [n.id, n.children![0].id]),
);

// 맨 위 대상별 카드 — 누르면 해당 절들을 펼치고 첫 절로 이동
const AUDIENCES = [
  { tag: "학생용", title: "출석 체크", desc: "주일에 내 이름 카드 누르기", open: ["check"] },
  { tag: "교사용", title: "출석 확인·현황", desc: "우리 반 확인 · 출석현황 · 생일자 · 말씀노트", open: ["confirm", "history", "birthday", "notes"] },
  { tag: "총무팀용", title: "학생 관리", desc: process.env.NODE_ENV === "development" ? "등록 · 고치기 · 지난 출석 · 장결자 · 교사 현황 · 말씀노트 시상" : "등록 · 고치기 · 지난 출석 · 장결자 · 말씀노트 시상", open: ["members"] },
];

const FAQ: FaqItem[] = [
  {
    q: "비밀번호를 넣었는데 창이 흔들리기만 해요",
    a: "비밀번호가 틀린 거예요. 출석부에 들어갈 때 쓰는 교사용 비밀번호와 학생 관리에 쓰는 관리자 비밀번호는 서로 달라요. 모르면 담당 교역자께 물어보세요.",
  },
  {
    q: "출석부를 열 때마다 비밀번호를 다시 물어요",
    a: "인터넷 창(탭)을 닫으면 다시 물어봐요. 창을 닫지 않고 두면 그동안은 다시 묻지 않아요.",
  },
  {
    q: "카드를 눌러도 아무 반응이 없어요",
    a: "카드는 주일과 성탄절(12월 25일) 당일에만 눌려요. 카드에 자물쇠가 보이면 지난 예배를 보고 있는 거예요. 지난 출석을 고치려면 총무팀 선생님에게 문의하세요.",
  },
  {
    q: "내 이름 카드가 안 보여요",
    a: "오전·오후 예배를 바르게 골랐는지 먼저 보세요. 처음 왔다면 새친구 버튼을 눌러 보세요. 그래도 없으면 선생님께 말씀해 주세요.",
  },
  {
    q: "오랜만에 나온 학생이 반 명단에 없어요",
    a: "오래 쉬었던 학생은 반 명단에서 빠져 있을 수 있어요. 새로 등록하지 말고, 휴대폰·태블릿의 이름 검색으로 찾아 체크하세요. PC라면 총무팀 선생님에게 출석을 넣어 달라고 하세요.",
  },
  {
    q: "이름 검색이 안 보여요",
    a: "이름 검색은 휴대폰·태블릿에서만 보여요. PC에서는 Ctrl+F(Mac은 ⌘+F)로 이름을 찾으세요. 태블릿에 마우스나 트랙패드를 연결하면 안 보일 수 있으니, 연결을 빼고 손가락으로 쓰세요.",
  },
  {
    q: "누른 출석이 다른 선생님 휴대폰에는 안 보여요",
    a: "다른 휴대폰에는 30초쯤 뒤에 바뀐 내용이 보여요. 바로 보고 싶으면 화면을 새로고침하세요.",
  },
  {
    q: "말씀노트 QR을 찍었는데 잘못된 주소라고 나와요",
    a: "QR이 찢어졌거나 예전 것일 수 있어요. 해당 반 보관함의 QR을 다시 찍어 보고, 그래도 안 되면 총무팀 선생님에게 문의하세요.",
  },
  {
    q: "등록이나 수정 완료를 눌렀는데 창이 안 닫혀요",
    a: "빨간 별(*)이 붙은 칸 중 비어 있는 칸이 없는지 보세요. 인터넷이 약하면 오래 걸릴 수 있으니 잠깐 기다렸다가 다시 눌러 보세요.",
  },
  {
    q: "학생을 잘못 지웠어요",
    a: "화면에서는 되살릴 수 없어요. 바로 관리 담당 선생님께 알려 주세요. 원본 자료에서 복구해야 해요.",
  },
];

export default function GuidePage() {
  const sessionAuth = useAuthGate("session");

  return (
    <PublicGate
      isAuthenticated={sessionAuth.isAuthenticated}
      checked={sessionAuth.checked}
      login={sessionAuth.login}
    >
      {sessionAuth.isAuthenticated ? <GuideContent /> : null}
    </PublicGate>
  );
}

function GuideContent() {
  const [openIds, setOpenIds] = useState<Set<string>>(() => new Set());
  const [activeId, setActiveId] = useState<string | null>(null);
  // 펼친 직후엔 접혀 있던 내용이 아직 DOM에 없으므로, 렌더가 끝난 뒤 스크롤한다
  const pendingScroll = useRef<string | null>(null);

  const openState = useMemo<GuideOpenState>(
    () => ({
      isOpen: (id) => openIds.has(id),
      toggle: (id) => {
        // 머리 버튼으로 펼칠 때도 주소창을 그 항목으로(goTo와 같은 이유). 접을 때는 그대로 둔다 —
        // 접은 뒤 주소가 다른 곳을 가리키면 "지금 보던 곳"이 사라진다
        if (!openIds.has(id)) window.history.replaceState(null, "", `#${id}`);
        setOpenIds((prev) => {
          const next = new Set(prev);
          if (next.has(id)) next.delete(id);
          else next.add(id);
          return next;
        });
      },
    }),
    [openIds],
  );

  // id(절 또는 작은 주제)를 펼치고 그 위치로 이동. also는 함께 펼칠 절(대상 카드용).
  // 작은 주제가 있는 절로 가면 첫 작은 주제도 펼친다(학생 관리 → 들어가기). 절 머리 버튼으로 열 때는 해당 없음
  const goTo = useCallback((id: string, also: string[] = []) => {
    const ids = [id, ...also];
    setOpenIds(
      (prev) =>
        new Set([
          ...prev,
          ...ids,
          ...ids.flatMap((x) => (PARENT[x] ? [PARENT[x]] : [])),
          ...ids.flatMap((x) => (FIRST_CHILD[x] ? [FIRST_CHILD[x]] : [])),
        ]),
    );
    pendingScroll.current = id;
    // 주소창도 그 항목으로 — 주소를 그대로 복사해 보내도 같은 위치가 열린다(머리 버튼으로 펼칠 때도 같음, 위 toggle).
    // replaceState라 뒤로가기 기록이 쌓이지 않고 hashchange도 일어나지 않아 아래 앵커 처리와 겹치지 않는다
    window.history.replaceState(null, "", `#${id}`);
  }, []);

  useEffect(() => {
    const id = pendingScroll.current;
    if (!id) return;
    pendingScroll.current = null;
    requestAnimationFrame(() => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      document.getElementById(id)?.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "start" });
    });
  }, [openIds]);

  // 주소 앵커(/guide#members-delete 등)로 들어오거나 앵커가 바뀌면 그 절을 펼친다
  useEffect(() => {
    const fromHash = () => {
      const hash = decodeURIComponent(window.location.hash.slice(1));
      const id = KNOWN_IDS.has(hash) ? hash : RETIRED_IDS[hash];
      if (id) goTo(id);
    };
    fromHash();
    window.addEventListener("hashchange", fromHash);
    return () => window.removeEventListener("hashchange", fromHash);
  }, [goTo]);

  // 지금 보고 있는 절 — 기준선(고정 바 바로 아래)을 지난 마지막 절. 펼치고 접으면 높이가 바뀌어 다시 계산
  useEffect(() => {
    let raf = 0;
    const update = () => {
      raf = 0;
      // 페이지 끝에 닿으면 마지막 절들은 기준선까지 못 올라오므로, 그때는 화면에 들어온 마지막 절을 고른다.
      // 단 스크롤이 실제로 있을 때만 — 절이 다 접혀 페이지가 화면보다 짧으면 처음부터 "끝"이라 마지막 절이 잘못 강조된다
      const { scrollHeight } = document.documentElement;
      const atBottom =
        scrollHeight > window.innerHeight + 2 && window.scrollY > 0 && Math.ceil(window.scrollY + window.innerHeight) >= scrollHeight - 2;
      const line = atBottom ? window.innerHeight - 1 : window.innerWidth >= 1024 ? 40 : 96;
      let current: string | null = null;
      for (const id of SECTION_IDS) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= line) current = id;
      }
      setActiveId(current);
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(update);
    };
    update();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(raf);
    };
  }, [openIds]);

  return (
    <main className="mx-auto w-full max-w-215 px-4 pt-6 pb-16 break-keep sm:px-6 lg:grid lg:max-w-270 lg:grid-cols-[180px_minmax(0,1fr)] lg:gap-10">
      <GuideNavSide items={NAV} activeId={activeId} onGo={goTo} />
      <div className="min-w-0">
        <header className="grid gap-3 pb-5 animate-[rise-in_0.5s_ease-out_both]">
          <Link
            href="/"
            className="flex w-fit items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-sm font-semibold text-paper hover:bg-ink/85"
          >
            <ArrowLeft className="size-3.5" />
            출석체크로
          </Link>
          <p className="font-display text-[0.7rem] tracking-[0.3em] text-stamp">USER GUIDE</p>
          <h1 className="font-display text-3xl font-bold text-ink sm:text-4xl">출석부 사용 안내</h1>
          <p className="text-ink/65">
            필요한 것만 눌러서 보세요. 사진 속 <b className="text-stamp">빨간 네모</b>가 누를 곳이에요.
          </p>
          <div className="grid grid-cols-3 gap-2">
            {AUDIENCES.map((a) => (
              <button
                key={a.tag}
                type="button"
                onClick={() => goTo(a.open[0], a.open)}
                className="grid content-start gap-0.5 rounded-2xl border-[1.5px] border-ink/15 bg-paper-deep p-3 text-left hover:border-ink/40 sm:p-4"
              >
                <span className="text-xs font-semibold tracking-[0.08em] text-stamp">{a.tag}</span>
                <span className="font-display text-[15px] leading-snug font-bold text-ink sm:text-lg">{a.title}</span>
                <span className="hidden text-sm text-ink/60 sm:block">{a.desc}</span>
              </button>
            ))}
          </div>
        </header>

        <GuideNavBar items={NAV} activeId={activeId} onGo={goTo} />

        <GuideOpenContext.Provider value={openState}>

          <GuideSection id="check" tag="학생용" title="출석 체크하기" description="주일 예배에 오면 내 이름 카드를 눌러요.">
            <GuideSteps>
              <GuideStep
                n={1}
                shot="10-check-session"
                alt="출석부 첫 화면. 위쪽에 출석일 상자와 오전·오후 예배 버튼이 있다."
                title={<><em>출석일</em>과 <em>예배(오전·오후)</em>를 확인하세요</>}
              >
                <p>① 출석일이 오늘 날짜인지 봐요. 주일과 성탄절(12월 25일)에 체크할 수 있어요.</p>
                <p>② 내가 드리는 예배를 골라요. 진한 색 버튼이 지금 고른 예배예요.</p>
              </GuideStep>
              <GuideStep
                n={2}
                shot="11-check-chip"
                alt="반 버튼 목록. 1-1반 버튼에 빨간 네모가 있다."
                title={<><em>내 반 버튼</em>을 누르세요</>}
              >
                <p>1학년 1반이면 <b>1-1반</b>을 눌러요. 우리 반 학생만 모아서 보여 줘요.</p>
                <p className="hint">처음 온 친구는 3학년 다음에 있는 <b>새친구</b> 버튼을 누르면 돼요. 다시 모두 보려면 맨 앞 <b>전체</b>를 누르세요.</p>
              </GuideStep>
              <GuideStep
                n={3}
                shot="12-check-card"
                alt="1-1반 카드 목록. 아직 누르지 않은 흰색 김하늘 카드에 빨간 네모가 있다."
                title={<><em>내 이름 카드</em>를 누르세요</>}
              >
                <p>카드 아무 곳이나 한 번 누르면 돼요.</p>
              </GuideStep>
              <GuideStep
                n={4}
                shot="13-check-stamped"
                alt="김하늘 카드가 빨간색으로 바뀌고 체크 표시가 붙었다. 위쪽 출석 숫자가 하나 늘었다."
                title={<>카드가 <em>빨갛게 바뀌고 ✓</em>가 붙으면 출석 완료예요</>}
              >
                <p>위쪽의 출석 숫자도 하나 늘어나요.</p>
                <p className="hint">잘못 눌렀다면 같은 카드를 <b>한 번 더</b> 누르세요. ✓가 사라지고 출석이 취소돼요.</p>
              </GuideStep>
            </GuideSteps>
          </GuideSection>

          <GuideSection id="confirm" tag="교사용" title="출석 확인하기" description="우리 반 학생이 잘 눌렀는지 확인하고, 빠진 학생은 대신 눌러요.">
            <GuideSteps>
              <GuideStep
                n={1}
                shot="20-confirm-class"
                alt="1-1반만 보이는 화면. 빨간 카드 두 장과 흰 카드 두 장이 있고, 흰 카드에 빨간 네모가 있다."
                title={<><em>우리 반 버튼</em>을 누르고 흰 카드를 찾으세요</>}
              >
                <p>빨간 카드(✓)는 출석, <b>흰 카드는 아직 안 누른 학생</b>이에요.</p>
                <p className="hint">반 이름 옆 숫자(예: 2 / 4)는 &lsquo;출석 / 전체&rsquo; 인원이에요.</p>
              </GuideStep>
              <GuideStep
                n={2}
                shot="21-confirm-tap"
                alt="최별 카드가 빨간색으로 바뀌었다."
                title={<>예배에 왔는데 안 누른 학생은 <em>선생님이 대신</em> 눌러 주세요</>}
              >
                <p>잘못 눌렀으면 한 번 더 누르면 취소돼요.</p>
                <p className="hint">다른 선생님 휴대폰에서 누른 출석은 30초쯤 뒤에 내 화면에도 보여요. 바로 보고 싶으면 화면을 새로고침하세요.</p>
              </GuideStep>
              <GuideStep
                n={3}
                shot="22-confirm-locked"
                alt="'지난 예배 출석 조회 중' 안내가 보이고, 카드는 회색으로 바뀌어 자물쇠가 붙어 있다."
                title={<><em>지난주 출석</em>은 이 화면에서 고칠 수 없어요</>}
              >
                <p>① 예배 날이 지나면 위에 &lsquo;지난 예배 출석 조회 중&rsquo; 안내가 나와요.</p>
                <p>② 카드에 자물쇠가 붙고 눌리지 않아요.</p>
                <p className="hint">지난 출석을 고치려면 총무팀 선생님에게 문의하세요.</p>
              </GuideStep>
            </GuideSteps>
          </GuideSection>

          <GuideSection id="search" tag="이름 검색" title="이름으로 찾아 체크하기" description="이름이나 초성으로 찾아 바로 출석을 눌러요. 휴대폰·태블릿에서 보여요.">
            <GuideSteps>
              <GuideStep
                n={1}
                shot="25-search-open"
                alt="출석부 첫 화면. 출석 요약 아래 '이름 검색' 칸에 빨간 네모가 있다."
                title={<>요약 아래 <em>이름 검색</em>을 누르세요</>}
              >
                <p>이름을 찾는 화면이 전체로 열려요.</p>
                <p className="hint">휴대폰·태블릿에서만 보여요. PC에서는 Ctrl+F(Mac은 ⌘+F)로 찾으세요. 화면을 내리면 오른쪽 아래 돋보기 버튼으로도 열려요.</p>
              </GuideStep>
              <GuideStep
                n={2}
                shot="26-search-type"
                alt="검색칸에 'ㄷ'을 넣자 강다온·신다솜·이바다 세 명이 나왔다. 이바다는 출석으로 표시돼 있다."
                title={<><em>이름</em>이나 <em>초성</em>으로 찾으세요</>}
              >
                <p>예: &lsquo;ㄱㅎㄴ&rsquo;, &lsquo;김하&rsquo;, &lsquo;하늘&rsquo; 모두 김하늘을 찾아요.</p>
                <p className="hint">이름 아래에 반·팀이 나와서 같은 이름도 구분할 수 있어요. 오래 쉬어서 반 명단에 없는 학생도 여기서 찾아 체크할 수 있어요.</p>
              </GuideStep>
              <GuideStep
                n={3}
                shot="27-search-check"
                alt="검색칸이 비워지고 '방금 체크 1명'에 강다온이 출석으로 올라와 있다."
                title={<>이름 줄을 누르면 <em>출석</em>이에요</>}
              >
                <p>검색어가 지워져서 다음 이름을 바로 쓸 수 있어요. 누른 사람은 &lsquo;방금 체크&rsquo;에 쌓여요.</p>
                <p className="hint">이미 출석한 줄을 누르면 출석이 취소돼요.</p>
              </GuideStep>
              <GuideStep
                n={4}
                shot="28-search-undo"
                alt="화면 아래에 '강다온 출석' 알림과 '실행 취소' 버튼이 떠 있다."
                title={<>잘못 눌렀으면 <em>실행 취소</em>를 누르세요</>}
              >
                <p>알림은 5초 뒤에 사라져요.</p>
                <p className="hint">알림이 사라졌으면 검색칸을 비울 때 보이는 &lsquo;방금 체크&rsquo; 줄의 취소를 누르세요. 검색 화면을 닫은 뒤에는 메인 화면에서 그 카드를 다시 누르세요.</p>
              </GuideStep>
              <GuideStep
                n={5}
                shot="29-search-absent"
                alt="'미출석만'이 켜져 아직 출석하지 않은 강다온·신다솜 두 명만 보인다."
                title={<><em>미출석만</em>을 켜면 아직 안 온 사람만 보여요</>}
              >
                <p>다 찾았으면 왼쪽 위 ‹ 버튼으로 닫으세요. 휴대폰의 뒤로가기로도 닫혀요.</p>
                <p className="hint">지난 예배를 볼 때는 잠겨서 체크되지 않아요.</p>
              </GuideStep>
            </GuideSteps>
          </GuideSection>

          <GuideSection id="history" tag="출석현황" title="출석현황 보기" description="주별·기간별 출석을 반마다 확인해요.">
            <GuideSteps>
              <GuideStep
                n={1}
                shot="30-history-entry"
                alt="메뉴가 열린 출석부 첫 화면. 출석현황 항목에 빨간 네모가 있다."
                title={<>메뉴(☰)를 열고 <em>출석현황</em>을 누르세요</>}
              >
                <p className="hint">PC에서는 메뉴 대신 화면 위쪽에 출석현황 버튼이 바로 보여요.</p>
              </GuideStep>
              <GuideStep
                n={2}
                shot="31-history-week"
                alt="출석 현황 조회 화면 위쪽. 날짜 선택, 기간 선택, 오전·오후 버튼, 선생님 포함 체크박스에 빨간 네모가 있다."
                title={<><em>날짜·기간·예배</em>를 고르세요</>}
              >
                <p>① 보고 싶은 예배 날짜를 골라요. 양옆 화살표로 앞뒤 예배로 넘길 수도 있어요.</p>
                <p>② 기간을 1주로 두면 그 주일 하루, 4주·8주 등으로 바꾸면 여러 주를 묶어서 봐요.</p>
                <p>③ 오전·오후 예배를 골라요.</p>
                <p>④ 학생만 보고 싶으면 <b>선생님 포함</b> 체크를 풀어요.</p>
                <p className="hint">다른 화면에 다녀오면 다시 선생님 포함으로 돌아와요.</p>
                <p className="hint">성탄절이 주일이 아니면 그날 하루만 볼 수 있어요. 여러 주를 묶어 볼 때는 주일만 세요.</p>
              </GuideStep>
              <GuideStep
                n={3}
                shot="32-history-chart"
                alt="학년별 출석 막대 차트. 1-1반 줄에 빨간 네모가 있다."
                title={<>반마다 <em>막대</em>로 출석을 보여 줘요</>}
              >
                <p>빨간 부분이 출석, 회색이 결석이에요. 오른쪽 숫자는 &lsquo;출석 / 전체&rsquo;예요.</p>
              </GuideStep>
              <GuideStep
                n={4}
                shot="33-history-modal"
                alt="1-1반 명단 창. 출석 2명과 결석 2명의 이름이 나뉘어 보인다."
                title={<>반 줄을 누르면 <em>누가 왔는지 명단</em>이 나와요</>}
              >
                <p>출석한 학생과 결석한 학생이 나뉘어 보여요. 창 오른쪽 위 ✕를 누르면 닫혀요.</p>
              </GuideStep>
              <GuideStep
                n={5}
                shot="34-history-period"
                alt="기간을 4주로 바꾼 화면. 4주 평균 숫자, 개근·부분 출석·결석 버튼, 주차별 출석 추이 그래프가 보인다."
                title={<>기간을 늘리면 <em>여러 주 평균</em>과 <em>개근·결석</em>을 볼 수 있어요</>}
              >
                <p>① 기간을 4주로 바꾸면 숫자가 &lsquo;4주 평균&rsquo;으로 바뀌어요.</p>
                <p>② <b>개근</b>(매주 출석)·<b>부분 출석</b>·<b>결석</b>(한 번도 안 옴) 인원이 나와요.</p>
                <p className="hint">아래 &lsquo;주차별 출석 추이&rsquo; 그래프에서 한 주를 누르면 그 주 화면으로 바뀌어요.</p>
              </GuideStep>
              <GuideStep
                n={6}
                shot="35-history-absent"
                alt="결석 명단 창. 4주 중 0회 출석한 학생 이름이 보인다."
                title={<><em>결석</em> 버튼을 누르면 한 번도 안 온 학생 명단이 나와요</>}
              >
                <p>심방이나 연락이 필요한 학생을 찾을 때 쓰면 좋아요.</p>
              </GuideStep>
            </GuideSteps>
          </GuideSection>

          <GuideSection id="birthday" tag="생일자" title="생일자 보기" description="달마다 생일인 학생과 선생님을 확인해요.">
            <GuideSteps>
              <GuideStep
                n={1}
                shot="40-birthday-entry"
                alt="메뉴가 열린 출석부 첫 화면. 생일축하 항목에 빨간 네모가 있다."
                title={<>메뉴(☰)를 열고 <em>생일축하</em>를 누르세요</>}
              >
                <p className="hint">PC에서는 화면 위쪽의 분홍색 생일축하 버튼을 누르면 돼요.</p>
              </GuideStep>
              <GuideStep
                n={2}
                shot="41-birthday-month"
                alt="생일자 화면. 다음 달 화살표와 오전반·오후반 버튼에 빨간 네모가 있다."
                title={<><em>달</em>과 <em>오전반·오후반</em>을 고르세요</>}
              >
                <p>처음에는 이번 달 생일자가 나와요.</p>
                <p>① 화살표로 이전 달·다음 달로 넘겨요.</p>
                <p>② 오전반·오후반을 바꿔 볼 수 있어요.</p>
              </GuideStep>
              <GuideStep
                n={3}
                shot="42-birthday-lunar"
                alt="11월 생일자 명단. 선생님 칸의 '11/23 (음력)' 표시에 빨간 네모가 있다."
                title={<>학년·새친구·선생님별로 <em>이름과 생일 날짜</em>가 나와요</>}
              >
                <p>① 날짜 옆 <b>(음력)</b>은 음력 생일인 분이에요. 날짜는 올해 양력으로 바꿔서 보여 줘요.</p>
                <p className="hint">오늘이 생일인 사람에게는 축하 표시가 붙어요.</p>
              </GuideStep>
            </GuideSteps>
          </GuideSection>

          <GuideSection id="notes" tag="교사용" title="말씀노트 체크하기" description="반 보관함의 QR을 찍고, 노트를 쓴 학생을 눌러요. 비밀번호는 필요 없어요.">
            <GuideSteps>
              <GuideStep
                n={1}
                shot="80-notes-open"
                alt="말씀노트 체크 화면. 위쪽의 반 이름과 선택된 날짜에 빨간 네모가 있다."
                title={<>QR을 찍고 <em>우리 반</em>과 <em>날짜</em>를 확인하세요</>}
              >
                <p>① 보관함 칸의 QR을 휴대폰 카메라로 찍으면 그 반 명단이 바로 열려요.</p>
                <p>② 진한 색 날짜가 지금 체크하는 날이에요. 가장 최근 일요일로 잡혀 있어요.</p>
              </GuideStep>
              <GuideStep
                n={2}
                shot="81-notes-check"
                alt="김하늘 카드가 빨갛게 바뀌고 체크 표시가 붙었다. 위쪽 체크 인원이 1명으로 늘었다."
                title={<>노트를 쓴 학생의 <em>이름 줄</em>을 누르세요</>}
              >
                <p>① 줄 아무 곳이나 누르면 ✓가 붙고, ② 위쪽 숫자가 늘어요. 내용이 짧아도 썼다면 체크해요.</p>
                <p className="hint">잘못 눌렀다면 같은 줄을 <b>한 번 더</b> 누르세요. 다른 선생님 휴대폰에는 30초쯤 뒤에 보여요.</p>
              </GuideStep>
              <GuideStep
                n={3}
                shot="82-notes-date"
                alt="지난 일요일 날짜를 고른 화면. 날짜 버튼과 결석 표시가 있는 박구름 줄에 빨간 네모가 있다."
                title={<>지난주 것은 <em>날짜</em>를 바꿔서 체크하세요</>}
              >
                <p>① 날짜 버튼을 옆으로 밀면 지금 기수(1~4월·5~8월·9~12월)의 지난 일요일을 고를 수 있어요. 새 기수가 시작되고 3주 동안은 지난 기수 날짜도 보여요. 단, 해가 바뀌면 지난해 날짜는 고를 수 없으니 12월 마지막 주는 12월 31일 안에 체크하세요.</p>
                <p>② 그날 결석한 학생은 흐리게 <b>결석</b>이라고 보여요. 노트를 냈다면 그대로 체크할 수 있어요.</p>
                <p className="hint">오래 쉬었다가 다시 나온 학생이 명단에 없으면 출석부에서 그날 출석을 먼저 체크하세요. 그러면 이 명단에도 나와요. 그래도 없으면 반이 정해지지 않은 학생이니 총무팀에 장결 해제와 반 배정을 부탁하세요.</p>
              </GuideStep>
            </GuideSteps>
          </GuideSection>

          <GuideSection id="members" tag="총무팀용" title="학생 관리" description="학생·교사·새친구를 등록하고 고치고 지워요. 관리자 비밀번호가 필요해요.">
            <GuideSubSection id="members-enter" title="들어가기">
              <GuideSteps>
                <GuideStep
                  n={1}
                  shot="50-members-menu"
                  alt="메뉴가 열린 출석부 첫 화면. 학생 관리 항목에 빨간 네모가 있다."
                  title={<>메뉴(☰)를 열고 <em>학생 관리</em>를 누르세요</>}
                >
                  <p className="hint">PC에서는 화면 위쪽의 자물쇠 모양 학생 관리 버튼을 누르면 돼요.</p>
                </GuideStep>
                <GuideStep
                  n={2}
                  shot="51-members-password"
                  alt="관리자 인증 창. 비밀번호 입력칸과 입장 버튼에 빨간 네모가 있다."
                  title={<><em>관리자 비밀번호</em>를 넣고 <em>입장</em>을 누르세요</>}
                >
                  <p>출석부에 들어갈 때 쓰는 교사용 비밀번호와 <b>다른 비밀번호</b>예요.</p>
                  <p className="hint">비밀번호가 틀리면 창이 흔들려요. 한 번 들어가면 인터넷 창을 닫기 전까지 다시 묻지 않아요.</p>
                </GuideStep>
              </GuideSteps>
            </GuideSubSection>

            <GuideSubSection id="members-register" title="등록하기">
              <GuideSteps>
                <GuideStep
                  n={1}
                  shot="52-members-buttons"
                  alt="학생·교사 관리 화면 위쪽. 학생, 교사, 새친구 등록 버튼에 빨간 네모가 있다."
                  title={<>위쪽 버튼으로 <em>누구를 등록할지</em> 고르세요</>}
                >
                  <p>① 학생 ② 교사 ③ 새친구(처음 와서 아직 반이 없는 친구)</p>
                  <p className="hint">휴대폰에서는 &lsquo;등록&rsquo; 글자 없이 학생·교사·새친구로만 보여요.</p>
                </GuideStep>
                <GuideStep
                  n={2}
                  shot="53-members-student-form"
                  alt="학생 등록 창. 소속, 이름, 학년, 반 칸에 빨간 네모가 있다."
                  title={<><em>빨간 별(*)</em>이 붙은 칸을 채우세요</>}
                >
                  <p>① 소속(오전반·오후반) ② 이름 ③ 학년 ④ 반은 꼭 넣어야 해요. 나머지 칸은 아는 것만 쓰면 돼요.</p>
                  <p className="hint">연락처는 숫자만 쓰면 가운데 줄(-)이 저절로 들어가요.</p>
                </GuideStep>
                <GuideStep
                  n={3}
                  shot="54-members-student-save"
                  alt="학생 등록 창 맨 아래. 등록 버튼에 빨간 네모가 있다."
                  title={<>맨 아래 <em>등록</em>을 누르세요</>}
                >
                  <p>창이 닫히면 저장이 끝난 거예요. 그만두려면 <b>취소</b>를 누르세요.</p>
                </GuideStep>
                <GuideStep
                  n={4}
                  shot="57-members-registered"
                  alt="출석부 첫 화면의 1-1반. 새로 등록한 홍길동 카드에 빨간 네모가 있다."
                  title={<>출석부에 <em>새 카드</em>가 생겼는지 확인하세요</>}
                >
                  <p>등록한 학생은 바로 출석 체크를 할 수 있어요.</p>
                  <p className="hint">다른 선생님 휴대폰에는 30초쯤 뒤에 보여요.</p>
                </GuideStep>
                <GuideStep
                  n={5}
                  shot="55-members-newfriend"
                  alt="새친구 등록 창. 학년이 새친구로 정해져 있고 반 칸은 비활성이다."
                  title={<>처음 온 친구는 <em>새친구 등록</em>으로 등록하세요</>}
                >
                  <p>① 학년이 &lsquo;새친구&rsquo;로 정해져 있어요. ② 반 칸은 비워 둬요(누를 수 없어요).</p>
                  <p className="hint">오래 쉬었던 학생이면 새로 등록하지 말고 장결자 관리에서 해제하세요. 같은 이름의 장결자가 있으면 저장하기 전에 알려 줘요.</p>
                  <p className="hint">나중에 반을 배정받으면 아래 &lsquo;정보 고치기&rsquo;에서 학년과 반을 바꾸면 돼요.</p>
                </GuideStep>
                <GuideStep
                  n={6}
                  shot="56-members-teacher"
                  alt="교사 등록 창. 소속, 이름, 팀 칸에 빨간 네모가 있다."
                  title={<>선생님은 <em>교사 등록</em>으로 등록하세요</>}
                >
                  <p>① 소속 ② 이름 ③ 팀(교역자·총무팀·예배지원팀·학년 교사·인턴교사·새친구반)을 넣어요.</p>
                  <p className="hint">음력 생일이면 생년월일 옆 <b>음력</b>에 체크하세요. 생일자 화면에 양력으로 바꿔 보여 줘요.</p>
                </GuideStep>
              </GuideSteps>
            </GuideSubSection>

            <GuideSubSection id="members-edit" title="정보 고치기">
              <GuideSteps>
                <GuideStep
                  n={1}
                  shot="60-edit-open"
                  alt="학생·교사 관리 화면의 1-1반 명단. 김하늘 이름 칸에 빨간 네모가 있다."
                  title={<>고칠 사람의 <em>이름</em>을 누르세요</>}
                >
                  <p>학생이든 선생님이든 같은 방법이에요.</p>
                  <p className="hint">찾기 어려우면 위쪽의 반·팀 버튼을 먼저 누르면 그 반만 보여요.</p>
                </GuideStep>
                <GuideStep
                  n={2}
                  shot="61-edit-form"
                  alt="학생 정보 수정 창. 학년이 1학년, 반이 2로 바뀌어 있고 두 칸에 빨간 네모가 있다."
                  title={<>바꿀 칸을 눌러 <em>새로 쓰세요</em></>}
                >
                  <p>사진은 새친구가 1학년 2반을 배정받아 ① 학년을 &lsquo;1학년&rsquo;으로, ② 반을 &lsquo;2&rsquo;로 바꾸는 모습이에요.</p>
                  <p className="hint">이렇게 바꾸면 새친구 묶음에서 1학년 2반으로 옮겨 가요.</p>
                </GuideStep>
                <GuideStep
                  n={3}
                  shot="62-edit-save"
                  alt="학생 정보 수정 창 맨 아래. 수정 완료 버튼에 빨간 네모가 있다."
                  title={<>화면을 내려 <em>수정 완료</em>를 누르세요</>}
                >
                  <p>창이 닫히면 저장된 거예요. 고친 걸 없던 일로 하려면 <b>취소</b>를 누르세요.</p>
                </GuideStep>
              </GuideSteps>
            </GuideSubSection>

            <GuideSubSection id="members-attendance" title="지난 출석 고치기">
              <GuideSteps>
                <GuideStep
                  n={1}
                  shot="63-attend-form"
                  alt="학생 정보 수정 창 아래쪽의 출석 수정 칸. 예배일 선택과 출석 추가·출석 취소 버튼에 빨간 네모가 있다."
                  title={<>이름을 눌러 창을 열고 아래쪽 <em>출석 수정</em>으로 내려가세요</>}
                >
                  <p>① 고칠 <b>예배 날짜</b>를 골라요.</p>
                  <p>② 그날 왔는데 빠졌으면 <b>출석 추가</b>, ③ 안 왔는데 잘못 눌렸으면 <b>출석 취소</b>를 눌러요.</p>
                  <p className="hint">그 사람의 소속(오전·오후) 예배로 기록돼요. 위쪽의 출석률 숫자도 바로 바뀌어요. 주일이 아닌 성탄절 출석은 기록만 되고 출석률에는 들어가지 않아요.</p>
                </GuideStep>
                <GuideStep
                  n={2}
                  shot="64-attend-added"
                  alt="출석 추가 버튼이 '추가됨 ✓'으로 바뀌었다."
                  title={<>버튼이 <em>추가됨 ✓</em>으로 바뀌면 끝이에요</>}
                >
                  <p>이미 출석으로 되어 있는 날에 출석 추가를 누르면 &lsquo;이미 출석 처리되어 있습니다&rsquo;라고 알려 줘요.</p>
                </GuideStep>
              </GuideSteps>
            </GuideSubSection>

            <GuideSubSection id="members-delete" title="지우기">
              <GuideWarning title="지우면 되돌릴 수 없어요">
                <ul>
                  <li>그 사람의 <b>지난 출석 기록도 모두 함께</b> 지워져요.</li>
                  <li>반만 바뀐 거라면 지우지 말고 위의 &lsquo;정보 고치기&rsquo;로 반을 바꾸세요.</li>
                  <li>헷갈리면 지우기 전에 담당 선생님이나 총무팀 선생님에게 먼저 물어보세요.</li>
                </ul>
              </GuideWarning>
              <GuideSteps>
                <GuideStep
                  n={1}
                  danger
                  shot="65-delete"
                  alt="학생 정보 수정 창 맨 아래 왼쪽의 분홍색 삭제 버튼에 빨간 네모가 있다."
                  title={<>지울 사람의 창을 열고 맨 아래 왼쪽 <em>삭제</em>를 누르세요</>}
                />
                <GuideStep
                  n={2}
                  danger
                  shot="66-delete-confirm"
                  alt="'정말 삭제할까요?' 문구 옆에 취소와 삭제 버튼이 나왔다. 삭제 버튼에 빨간 네모가 있다."
                  title={<><em>정말 삭제할까요?</em>가 나오면 한 번 더 <em>삭제</em>를 누르세요</>}
                >
                  <p>마음이 바뀌었으면 옆의 <b>취소</b>를 누르세요. 아무것도 지워지지 않아요.</p>
                </GuideStep>
                <GuideStep
                  n={3}
                  danger
                  shot="67-deleted"
                  alt="학생·교사 관리 화면. 1-1반 버튼의 숫자가 3으로 줄었다."
                  title={<>명단에서 사라졌는지 확인하세요</>}
                >
                  <p>사진에서는 1-1반이 4명에서 <b>3명</b>으로 줄었어요.</p>
                </GuideStep>
              </GuideSteps>
            </GuideSubSection>

            <GuideSubSection id="members-absentees" title="장결자 관리">
              <GuideSteps>
                <GuideStep
                  n={1}
                  shot="74-absent-entry"
                  alt="학생·교사 관리 화면 위쪽. 장결자 버튼에 빨간 네모가 있다."
                  title={<>학생 관리 화면에서 <em>장결자</em>를 누르세요</>}
                >
                  <p>오래 나오지 않는 학생을 <b>장결자</b>로 지정하면 출석부 명단과 출석률에서 빠져요. 지난 기록은 지워지지 않아요.</p>
                  <p className="hint">학생 관리에 들어갈 때 넣은 관리자 비밀번호로 그대로 열려요.</p>
                </GuideStep>
                <GuideStep
                  n={2}
                  shot="75-absent-candidate"
                  alt="장결자 관리 화면의 장결 후보 탭. 장결 후보 버튼과 송아라 줄의 지정 버튼에 빨간 네모가 있다."
                  title={<><em>장결 후보</em>에서 학생을 확인하고 <em>지정</em>을 누르세요</>}
                >
                  <p>① 예배가 있던 주일 12번을 연속으로 결석한 학생이 후보로 나와요.</p>
                  <p>② 저절로 장결자가 되지는 않아요. 확인한 뒤 <b>지정</b>을 눌러야 해요.</p>
                  <p className="hint">후보가 아닌 학생은 학생 관리에서 이름을 눌러 아래쪽 <b>장결 지정</b>으로 지정할 수 있어요. 새해에는 주일 12번이 쌓일 때까지 후보가 나오지 않아요.</p>
                </GuideStep>
                <GuideStep
                  n={3}
                  shot="76-absent-confirm"
                  alt="'송아라 학생을 장결로 지정할까요?' 확인 창. 장결 지정 버튼에 빨간 네모가 있다."
                  title={<>확인 창에서 <em>장결 지정</em>을 누르세요</>}
                >
                  <p>가장 최근 예배일부터 명단과 출석률에서 빠져요. 그 전 주의 출석률은 그대로예요.</p>
                  <p className="hint">장결자가 다시 나온 날은 휴대폰의 이름 검색으로 체크하세요. PC에서는 장결자 화면에서 이름을 눌러 <b>출석 추가</b>를 하면 돼요.</p>
                </GuideStep>
                <GuideStep
                  n={4}
                  shot="77-absent-returned"
                  alt="장결자 관리 화면 맨 위의 다시 출석한 학생 알림. 알림 글과 해제 버튼에 빨간 네모가 있다."
                  title={<>다시 나온 학생은 <em>해제</em>하세요</>}
                >
                  <p>① 최근에 다시 출석한 장결자를 맨 위에 알려 줘요. 지정한 뒤 몇 번 나왔는지도 보여요.</p>
                  <p>② 계속 나오면 <b>해제</b>를 눌러요. 원래 반 명단으로 돌아가요. 반이 없는 학생은 반을 먼저 골라야 해요.</p>
                  <p className="hint">해제하면 쉬는 동안의 결석도 지난 출석률에 다시 들어가요. 한 번만 나왔다면 조금 더 지켜보고 해제하세요.</p>
                </GuideStep>
                <GuideStep
                  n={5}
                  shot="78-absent-bulk"
                  alt="장결자 탭에서 하소라와 남가온을 체크한 화면. 체크 칸과 아래 막대의 2명 장결 해제 버튼에 빨간 네모가 있다."
                  title={<>여러 명은 <em>체크</em>해서 한 번에 처리하세요</>}
                >
                  <p>① 이름 왼쪽 칸을 체크하세요. <b>전체 선택</b>을 누르면 그 탭 학생이 모두 골라져요.</p>
                  <p>② 막대의 <b>n명 장결 지정</b>(장결 후보 탭) 또는 <b>n명 장결 해제</b>(장결자 탭)를 누르고, 확인 창에서 한 번 더 누르세요. 휴대폰은 화면 아래, PC는 탭 바로 아래에 막대가 나와요.</p>
                  <p className="hint">반이 정해지지 않은 학생은 돌아갈 반을 골라야 해서 한꺼번에 해제되지 않아요. 그 학생은 해제 버튼으로 한 명씩 해제하세요.</p>
                </GuideStep>
              </GuideSteps>
            </GuideSubSection>

            {process.env.NODE_ENV === "development" && (
              <GuideSubSection id="members-teachers" title="교사 현황 보기">
                <GuideSteps>
                  <GuideStep
                    n={1}
                    shot="70-teachers-entry"
                    alt="학생·교사 관리 화면 위쪽. 교사 현황 버튼에 빨간 네모가 있다."
                    title={<>학생 관리 화면에서 <em>교사 현황</em>을 누르세요</>}
                  >
                    <p className="hint">학생 관리에 들어갈 때 넣은 관리자 비밀번호로 그대로 열려요.</p>
                  </GuideStep>
                  <GuideStep
                    n={2}
                    shot="71-teachers-top"
                    alt="교사 현황 화면 위쪽. 오전반·오후반 버튼, 팀 버튼 줄, 이름 검색 칸에 빨간 네모가 있다."
                    title={<><em>반·팀</em>을 고르거나 <em>이름</em>으로 찾으세요</>}
                  >
                    <p>① 오전반·오후반 ② 팀(교역자·총무팀·예배지원팀·학년 교사·인턴교사·새친구반) ③ 이름 검색</p>
                    <p className="hint">표 맨 위 제목(이름·팀 등)을 누르면 그 순서로 정렬돼요. 팀 버튼은 옆으로 밀어서 더 볼 수 있어요.</p>
                  </GuideStep>
                  <GuideStep
                    n={3}
                    shot="72-teachers-phone"
                    alt="이름 검색 칸에 김철수를 넣어 한 줄만 남았다. 초록색 연락처에 빨간 네모가 있다."
                    title={<>초록색 <em>연락처</em>를 누르면 바로 전화가 걸려요</>}
                  >
                    <p>① 이름을 넣으면 그 선생님만 남아요. ② 휴대폰에서 연락처를 누르면 전화 앱이 열려요.</p>
                  </GuideStep>
                  <GuideStep
                    n={4}
                    shot="73-teachers-rate"
                    alt="표를 옆으로 민 모습. 출석률(1년기준) 칸에 색 막대와 퍼센트가 보인다."
                    title={<>표를 옆으로 밀면 <em>출석률(1년 기준)</em>이 보여요</>}
                  >
                    <p>최근 1년 동안 예배가 있었던 날 중 몇 번 왔는지예요. 막대 색은 초록(80% 이상)·노랑(50% 이상)·빨강(그 아래)이에요.</p>
                  </GuideStep>
                </GuideSteps>
              </GuideSubSection>
            )}

            <GuideSubSection id="members-notes" title="말씀노트 시상 명단">
              <GuideSteps>
                <GuideStep
                  n={1}
                  shot="83-notes-entry"
                  alt="학생·교사 관리 화면 위쪽. 말씀노트 버튼에 빨간 네모가 있다."
                  title={<>학생 관리 화면에서 <em>말씀노트</em>를 누르세요</>}
                >
                  <p className="hint">학생 관리에 들어갈 때 넣은 관리자 비밀번호로 그대로 열려요.</p>
                </GuideStep>
                <GuideStep
                  n={2}
                  shot="84-notes-summary"
                  alt="말씀노트 시상 화면 위쪽. 기간 선택 칸, 시상 대상·전체·일요일 숫자판, 시상 명단 복사 버튼에 빨간 네모가 있다."
                  title={<><em>기간</em>을 고르면 시상 대상이 바로 보여요</>}
                >
                  <p>① 1기(1~4월)·2기(5~8월)·3기(9~12월) 중에서 골라요. 처음에는 지금 기간이 열려요.</p>
                  <p>② 시상 대상 수, 전체 학생 수, 그 기간의 일요일 수예요.</p>
                  <p>③ <b>시상 명단 복사</b>를 누르면 12회 이상 학생만 복사돼요. 카카오톡이나 엑셀에 붙여 넣으세요.</p>
                  <p className="hint">그 기간이 끝나기 전에 장결자가 된 학생은 빠져요. 12회 이상 썼다면 그대로 나와요.</p>
                  <p className="hint">올해 기간만 볼 수 있어요. 3기 명단은 12월 31일 안에 복사해 두세요. 12회 이상이 없으면 복사 버튼이 꺼져 있어요.</p>
                </GuideStep>
                <GuideStep
                  n={3}
                  shot="85-notes-line"
                  alt="시상 기준 12회 구분선에 빨간 네모가 있다. 선 위는 12회 이상 학생이 초록색으로, 선 아래는 흰색으로 보인다."
                  title={<><em>시상 기준 12회</em> 선 위가 수상자예요</>}
                >
                  <p>① 많이 쓴 순서로 나오고, 선 아래는 아직 12회가 안 된 학생이에요. 선 아래는 20명씩 보여 주고, 맨 아래 <b>더 보기</b>를 누르면 이어서 나와요.</p>
                  <p className="hint">오전·오후 버튼을 누르면 그 예배 학생만 보고 복사할 수 있어요.</p>
                </GuideStep>
              </GuideSteps>
            </GuideSubSection>
          </GuideSection>

          <GuideSection id="faq" tag="잘 안 될 때" title="자주 묻는 것">
            <GuideFaq items={FAQ} />
          </GuideSection>
        </GuideOpenContext.Provider>
      </div>
    </main>
  );
}
