"use client";
// 출석체크 메인 페이지 — 학생/교사 출석 토글 및 요약 통계

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { BookUser, Cake, CircleHelp, ClipboardList, Lock, TriangleAlert } from "lucide-react";
import { Header } from "@/components/layout/Header";
import { MobileNavMenu } from "@/components/layout/MobileNavMenu";
import { PublicGate } from "@/components/common/PublicGate";
import { SummaryBar } from "@/components/attendance/SummaryBar";
import { FloatingSummaryBar } from "@/components/attendance/FloatingSummaryBar";
import {
  FilterChips,
  type FilterState,
} from "@/components/attendance/FilterChips";
import { GradeSection } from "@/components/attendance/GradeSection";
import { GradeSectionSkeleton } from "@/components/attendance/GradeSectionSkeleton";
import { SearchLauncher } from "@/components/attendance/SearchLauncher";
import { SearchFab } from "@/components/attendance/SearchFab";
import { SearchOverlay, type SearchOverlayHandle } from "@/components/attendance/SearchOverlay";
import { useRoster } from "@/hooks/useRoster";
import { useAttendance } from "@/hooks/useAttendance";
import { useAuthGate } from "@/hooks/useAuthGate";
import { formatDateLabel, getTodayInSeoul, mostRecentServiceDate, parseInputDate, toInputDateValue } from "@/lib/date";
import {
  groupStudentsAndTeachers,
  countMembers,
  type TopGroup,
} from "@/lib/group-members";
import { isCounted } from "@/lib/absence";
import { toSearchItems } from "@/lib/name-search";
import type { MemberType, Session } from "@/types";

function applyFilter(groups: TopGroup[], filter: FilterState): TopGroup[] {
  if (filter.level === "all") return groups;
  if (filter.level === "top") {
    return groups.filter((g) => g.key === filter.key);
  }
  return groups
    .filter((g) => g.key === filter.topKey)
    .map((g) => ({
      ...g,
      subGroups: g.subGroups?.filter((sg) => sg.key === filter.subKey),
    }));
}

export default function Home() {
  const [session, setSession] = useState<Session>("오전");
  // 평일에 열어도 항상 가장 최근 예배일(일요일·12/25) 기준으로 출석 조회/토글.
  // date가 아니라 today를 상태로 둔다 — 12/25→12/26처럼 date가 그대로인 날에도 다시 그려져 카드가 잠긴다
  const [today, setToday] = useState(() => toInputDateValue(getTodayInSeoul()));
  const date = toInputDateValue(mostRecentServiceDate(parseInputDate(today)));
  const [filter, setFilter] = useState<FilterState>({ level: "all" });
  const summaryRef = useRef<HTMLDivElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<SearchOverlayHandle>(null);
  const launcherRef = useRef<HTMLDivElement>(null);

  // 학년/교사/새친구/확인 필요 등 특정 그룹으로 필터링하면 해당 결과가 화면 아래에 나타나는데,
  // 스크롤 위치는 그대로라 필터 전 스크롤이 깊었으면 빈 영역만 보이는 문제가 있었다.
  // "전체"는 목록이 줄어드는 게 아니라 늘어나는 방향이라 같은 문제가 없으므로 스크롤하지 않는다.
  useEffect(() => {
    if (filter.level === "all") return;
    resultsRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [filter]);

  // 켜 둔 화면이 지난 예배일에 머물면 주일에도 카드가 잠긴다 — 화면으로 돌아올 때와 1분마다 오늘을 다시 확인한다
  useEffect(() => {
    function refreshToday() {
      if (document.visibilityState !== "visible") return;
      setToday(toInputDateValue(getTodayInSeoul()));
    }
    document.addEventListener("visibilitychange", refreshToday);
    const timer = setInterval(refreshToday, 60_000);
    return () => {
      document.removeEventListener("visibilitychange", refreshToday);
      clearInterval(timer);
    };
  }, []);

  // 단일 인스턴스만 유지 — PublicGate에도 이 값을 그대로 props로 넘겨서
  // 로그인 직후 데이터 훅의 enabled가 함께 갱신되도록 한다 (별도 호출 금지)
  const sessionAuth = useAuthGate("session");
  const isSessionAuthenticated = sessionAuth.isAuthenticated;

  const { data: roster, isLoading: rosterLoading, isError: rosterError } = useRoster(
    session,
    isSessionAuthenticated,
  );
  const {
    attendedIds,
    isLoading: attendanceLoading,
    isError: attendanceError,
    toggle,
  } = useAttendance(date, session, isSessionAuthenticated);

  // 인증 전에는 "아직 로딩 중"으로 취급한다 — useRoster의 enabled:false는 새 요청만 막고
  // 캐시 읽기는 막지 못해서, 다른 화면(교적부 등)이 같은 queryKey로 받아둔 데이터가 있으면
  // 게이트 모달 뒤에 출석 카드와 요약 숫자가 그대로 그려진다 (useRoster.ts 주석 참고)
  const isLoading = !isSessionAuthenticated || rosterLoading || attendanceLoading;
  const isError = rosterError || attendanceError;

  // 화면이 다루는 날짜(date)가 실제 오늘과 같을 때만 체크 가능 — 지난 예배는 조회만,
  // 수정은 학생 관리 화면에서
  const isCheckable = today === date;

  // 장결자는 명단에서 빼고 이름 검색에만 남긴다 — 다시 나온 날 검색으로 체크한다
  const absentees = useMemo(
    () => (roster?.students ?? []).filter((s) => !isCounted(s.absentSince, date, false)),
    [roster, date],
  );
  const groups = useMemo(
    () =>
      groupStudentsAndTeachers(
        (roster?.students ?? []).filter((s) => isCounted(s.absentSince, date, false)),
        roster?.teachers ?? [],
      ),
    [roster, date],
  );
  const visibleGroups = useMemo(
    () => applyFilter(groups, filter),
    [groups, filter],
  );
  const searchItems = useMemo(() => toSearchItems(groups, absentees), [groups, absentees]);
  // 출석한 장결자는 그날만 전체 인원에 더한다 — 출석 인원만 늘면 출석률이 100%를 넘을 수 있다
  const total = useMemo(
    () =>
      groups.reduce((sum, g) => sum + countMembers(g), 0) +
      absentees.filter((s) => attendedIds.has(s.id)).length,
    [groups, absentees, attendedIds],
  );
  // 출석 인원 = 이 세션 명단 ∩ attendedIds. attendedIds는 세션 무관(날짜 전체 출석자)이라
  // 크기를 그대로 쓰면 반대 세션까지 세므로, 반드시 명단과 교집합해야 한다 (/history와 동일 방식)
  const attendedCount = useMemo(() => {
    const members = [...(roster?.students ?? []), ...(roster?.teachers ?? [])];
    return members.filter((m) => attendedIds.has(m.id)).length;
  }, [roster, attendedIds]);

  const memberLookup = useMemo(() => {
    const map = new Map<
      string,
      { grade: string; class: string; name: string; type: MemberType }
    >();
    for (const s of roster?.students ?? []) {
      map.set(s.id, { grade: s.grade, class: s.class, name: s.name, type: "student" });
    }
    for (const t of roster?.teachers ?? []) {
      map.set(t.id, { grade: "", class: "", name: t.name, type: "teacher" });
    }
    return map;
  }, [roster]);

  // 토글했으면 true — 이름 검색 오버레이가 알림·방금 체크를 띄울지 판단할 때 쓴다
  function toggleMember(id: string): boolean {
    // 카드가 이미 잠겨 있어 클릭이 안 되지만, 방어적으로 한 번 더 막는다
    if (!isCheckable) return false;
    const member = memberLookup.get(id);
    if (!member) return false;
    toggle({ date, session, studentId: id, ...member });
    return true;
  }

  return (
    <PublicGate
      isAuthenticated={sessionAuth.isAuthenticated}
      checked={sessionAuth.checked}
      login={sessionAuth.login}
    >
    <main className="mx-auto flex w-full max-w-[1368px] flex-col gap-4 px-4 py-6 sm:px-6 lg:px-8">
      <div className="animate-[rise-in_0.5s_ease-out_both] text-center">
        <p className="font-display text-[0.7rem] tracking-[0.3em] text-stamp">
          SUNDAY WORSHIP ROLL CALL
        </p>
        <h1 className="font-display text-3xl font-bold text-ink">
          광염 고등부 전자출석부
        </h1>
      </div>

      <div
        className="animate-[rise-in_0.5s_ease-out_both]"
        style={{ animationDelay: "70ms" }}
      >
        <Header
          session={session}
          date={date}
          onSessionChange={(s) => {
            setSession(s);
            setFilter({ level: "all" });
          }}
          actions={
            <div className="flex w-full flex-wrap items-center justify-center gap-2 sm:contents">
              <div className="flex items-center gap-2">
                <Link
                  href="/history"
                  className="flex items-center gap-1.5 rounded-full bg-ink/8 px-3.5 py-2 text-sm font-semibold text-ink hover:bg-ink/14"
                >
                  <ClipboardList className="size-4" />
                  출석현황
                </Link>
                <Link
                  href="/birthday"
                  className="flex items-center gap-1.5 rounded-full bg-celebrate px-3 py-1.5 text-sm font-semibold text-paper hover:opacity-90"
                >
                  <Cake className="size-4" />
                  생일축하
                </Link>
                {/* 교적부는 개발 서버 전용(next.config.ts pageExtensions) — 상수로 빼면 Turbopack이 접지 못해 링크가 운영 번들에 남으므로 조건을 그 자리에 직접 쓴다 */}
                {process.env.NODE_ENV === "development" && (
                  <Link
                    href="/registry"
                    className="flex items-center gap-1.5 rounded-full bg-teal px-3 py-1.5 text-sm font-semibold text-paper hover:opacity-90"
                  >
                    <BookUser className="size-4" />
                    교적부
                  </Link>
                )}
              </div>
              <div className="hidden h-7 w-[1.5px] self-center rounded-full bg-ink/40 lg:block" />
              {/* 학생 관리 + 사용 안내를 한 묶음으로 — 헤더 줄이 justify-between이라 따로 두면 학생 관리가 가운데로 밀린다 */}
              <div className="flex items-center gap-2">
                <Link
                  href="/members"
                  className="flex items-center gap-1.5 rounded-full bg-ink px-3.5 py-2 text-sm font-semibold text-paper hover:bg-ink/85"
                >
                  <Lock className="size-3.5" />
                  학생 관리
                </Link>
                {/* 640px(sm)에서는 헤더 버튼 줄이 넘치므로 md 미만은 ? 아이콘만 — 이름은 aria-label/title로 */}
                <Link
                  href="/guide"
                  aria-label="사용 안내"
                  title="사용 안내"
                  className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-ink/25 px-2.5 py-1.5 text-sm font-semibold text-ink/70 hover:border-ink/45 hover:text-ink md:px-3"
                >
                  <CircleHelp className="size-4 md:size-3.5" />
                  <span className="hidden md:inline">사용 안내</span>
                </Link>
              </div>
            </div>
          }
          mobileMenu={
            <MobileNavMenu
              items={[
                {
                  key: "history",
                  label: "출석현황",
                  icon: ClipboardList,
                  barClass: "bg-ink",
                  iconClass: "text-ink",
                  href: "/history",
                },
                {
                  key: "birthday",
                  label: "생일축하",
                  icon: Cake,
                  barClass: "bg-celebrate",
                  iconClass: "text-celebrate",
                  href: "/birthday",
                },
                ...(process.env.NODE_ENV === "development"
                  ? [
                      {
                        key: "registry",
                        label: "교적부",
                        icon: BookUser,
                        barClass: "bg-teal",
                        iconClass: "text-teal",
                        href: "/registry",
                      },
                    ]
                  : []),
                {
                  key: "members",
                  label: "학생 관리",
                  icon: Lock,
                  barClass: "bg-stamp",
                  iconClass: "text-stamp",
                  href: "/members",
                },
                {
                  key: "guide",
                  label: "사용 안내",
                  icon: CircleHelp,
                  barClass: "bg-ink/30",
                  iconClass: "text-ink/60",
                  href: "/guide",
                },
              ]}
            />
          }
        />
      </div>

      {!isLoading && !isCheckable && (
        <div
          className="flex items-center gap-2 rounded-xl border border-ink/15 bg-ink/5 px-4 py-2.5 text-sm font-medium text-ink/60 animate-[rise-in_0.4s_ease-out_both]"
          style={{ animationDelay: "100ms" }}
        >
          <TriangleAlert className="size-4 shrink-0 text-ink/40" />
          지난 예배 출석({formatDateLabel(parseInputDate(date))}) 조회 중 — 출석 수정은 학생 관리에서 가능합니다
        </div>
      )}

      <div
        ref={summaryRef}
        className="animate-[rise-in_0.5s_ease-out_both]"
        style={{ animationDelay: "140ms" }}
      >
        <SummaryBar total={total} attended={attendedCount} loading={isLoading} />
      </div>
      <FloatingSummaryBar
        anchorRef={summaryRef}
        total={total}
        attended={attendedCount}
        loading={isLoading}
      />

      {/* 터치 기기 전용 이름 검색 — 데이터가 준비된 뒤에만(인증 포함) 그린다 */}
      {!isLoading && !isError && (
        <>
          <div
            ref={launcherRef}
            className="hidden animate-[rise-in_0.5s_ease-out_both] pointer-coarse:block"
            style={{ animationDelay: "175ms" }}
          >
            <SearchLauncher onOpen={(from) => searchRef.current?.open(from)} />
          </div>
          <SearchFab anchorRef={launcherRef} onOpen={(from) => searchRef.current?.open(from)} />
        </>
      )}

      <div
        className="animate-[rise-in_0.5s_ease-out_both]"
        style={{ animationDelay: "210ms" }}
      >
        <FilterChips groups={groups} active={filter} onSelect={setFilter} />
      </div>

      <div ref={resultsRef} className="flex scroll-mt-20 flex-col gap-4">
        {isLoading ? (
          Array.from({ length: 2 }).map((_, i) => <GradeSectionSkeleton key={i} />)
        ) : isError ? (
          <p className="py-12 text-center text-ink/40">데이터를 불러오지 못했습니다</p>
        ) : (
          visibleGroups.map((group, i) => (
            <div
              key={group.key}
              className="animate-[rise-in_0.5s_ease-out_both]"
              style={{ animationDelay: `${280 + i * 70}ms` }}
            >
              <GradeSection
                group={group}
                attendedIds={attendedIds}
                locked={!isCheckable}
                onToggle={toggleMember}
              />
            </div>
          ))
        )}
      </div>
    </main>
    {!isLoading && !isError && (
      <SearchOverlay
        ref={searchRef}
        session={session}
        items={searchItems}
        attendedIds={attendedIds}
        attended={attendedCount}
        total={total}
        checkable={isCheckable}
        onToggle={toggleMember}
      />
    )}
    </PublicGate>
  );
}
