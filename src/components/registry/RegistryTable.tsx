"use client";
// 교적부 통합 테이블 — 상단 컨트롤바(세션/학년 탭 + 이름 검색 + 카운트) + 반별 담당교사 칩 +
// sticky 스프레드시트 그리드. TanStack Table이 정렬/필터 로직을, 마크업/스타일은 직접 통제한다.
//
// sticky 처리: 단일 overflow-auto 컨테이너 안에서 헤더 행(top 고정)과 좌측 번호·이름 2열(left 고정).
// 좌상단 교차 셀은 z-index를 최상위로 둬 가로/세로 스크롤 모두에서 가려지지 않게 한다.

import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import {
  flexRender,
  getCoreRowModel,
  getFilteredRowModel,
  getSortedRowModel,
  useReactTable,
  type ColumnDef,
  type ColumnFiltersState,
  type SortingFn,
  type SortingState,
} from "@tanstack/react-table";
import { ChevronDown, ChevronUp, ChevronsUpDown, Search, X } from "lucide-react";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { RollingNumber } from "@/components/common/RollingNumber";
import { RateBar } from "@/components/registry/RateBar";
import {
  homeroomLabel,
  homeroomOf,
  newFamilyLabel,
  newFamilyTeachersOf,
} from "@/lib/homeroom";
import { attendanceGrade, GRADE_RANK, type AttendanceGrade } from "@/lib/attendance-grade";
import { formatPhoneDisplay, splitPhones } from "@/lib/phone";
import type { HalfTermStats } from "@/api/stats";
import type { RosterTeacher, Session, Student } from "@/types";

// 셀/헤더의 sticky·정렬 부가정보 (TanStack ColumnMeta로 전달)
// clamp: 긴 텍스트를 폭 고정 + 최대 2줄로 자름 — 나머지는 nowrap 유지
// widthClass: clamp 컬럼의 폭을 컬럼별로 개별 지정(미지정 시 기본값 사용)
type ColMeta = { sticky?: "num" | "name"; align?: "center"; clamp?: boolean; widthClass?: string };

/**
 * 표에 실제로 들어가는 행 — 학생 원본 + 출석 계산값.
 *
 * ⚠️ 계산값을 accessorFn(= props를 클로저로 읽는 방식)으로 두면 안 된다.
 * TanStack은 행 값(getValue)을 행 인스턴스에 캐시하는데, getCoreRowModel은 data가
 * 바뀔 때만 행을 재생성한다. rates 응답은 표가 그려진 뒤 도착하므로 accessorFn을 쓰면
 * "첫 렌더의 undefined(=0)"가 캐시에 박히고 cell만 새 값을 읽어 "0/26" 같은 모순이 생긴다.
 * 계산값을 data에 합쳐 두면 응답 도착 시 data 정체성이 바뀌어 행이 재생성된다.
 */
type RegistryRow = Student & {
  /** 최근 1년 출석률(정수 %) */
  rate1y: number;
  /** 출석등급 — rate1y로 계산, 학년이 새친구면 "새친구" (학년 필드 grade와 다른 값) */
  attGrade: AttendanceGrade | "새친구";
  /** 올해 상반기 출석 횟수 */
  h1Count: number;
  /** 올해 하반기 출석 횟수 */
  h2Count: number;
};

// 학년 1→2→3→새친구 순서 고정 (기본 문자열 정렬은 "새친구"가 애매하게 끼는 것 방지)
const gradeRank = (g: string) => (g === "새친구" ? 99 : parseInt(g, 10) || 98);
const gradeSort: SortingFn<RegistryRow> = (a, b, id) =>
  gradeRank(a.getValue(id)) - gradeRank(b.getValue(id));

// 반 번호가 문자열이라 "10"이 "1","2" 사이로 가는 것 방지 (numeric 비교)
const classSort: SortingFn<RegistryRow> = (a, b, id) =>
  String(a.getValue(id)).localeCompare(String(b.getValue(id)), "ko", { numeric: true });

// 출석등급 상 → 중 → 하 → 장결 → 새친구 (오름차순 클릭 시 이 순서). 같은 등급은 방향과 상관없이 출석률 높은 순.
// TanStack은 내림차순이면 비교 결과 전체를 뒤집으므로, 내림차순일 때는 출석률 비교를 미리 반대로 둔다
const makeAttGradeSort = (desc: boolean): SortingFn<RegistryRow> => (a, b, id) =>
  GRADE_RANK[b.getValue<RegistryRow["attGrade"]>(id)] - GRADE_RANK[a.getValue<RegistryRow["attGrade"]>(id)] ||
  (desc ? -1 : 1) * (b.original.rate1y - a.original.rate1y);

// 출석등급 배지 — 장결은 채움으로 가장 눈에 띄게, 새친구는 등급이 아니라 색 없는 글자
const GRADE_BADGE: Record<RegistryRow["attGrade"], string> = {
  상: "border-teal/50 bg-teal/10 text-teal",
  중: "border-gold/50 bg-gold/10 text-gold",
  하: "border-stamp/60 text-stamp",
  장결: "border-stamp bg-stamp text-stamp-foreground",
  새친구: "border-transparent text-ink/60",
};

function GradeBadge({ grade }: { grade: RegistryRow["attGrade"] }) {
  return (
    <span className={`inline-block rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap ${GRADE_BADGE[grade]}`}>
      {grade}
    </span>
  );
}

const GRADE_TABS = ["전체", "1", "2", "3"] as const;
type GradeTab = (typeof GRADE_TABS)[number] | "새친구";

function gradeTabLabel(tab: GradeTab): string {
  if (tab === "전체" || tab === "새친구") return tab;
  return `${tab}학년`;
}

// 클릭한 탭을 가로 스크롤 컨테이너의 정중앙으로 이동(모바일 탭 UX).
// block:"nearest"로 세로(페이지) 스크롤은 건드리지 않음, 리듀스드모션이면 즉시 이동.
function centerTab(el: HTMLElement) {
  el.scrollIntoView({
    inline: "center",
    block: "nearest",
    behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth",
  });
}

interface RegistryTableProps {
  students: Student[];
  /** 같은 세션 교사 — 반별 담임·부담임·새친구 담당 칩용 */
  teachers: RosterTeacher[];
  session: Session;
  onSessionChange: (session: Session) => void;
  /** id → 1년 출석률(정수 %). 시트의 출석률 컬럼이 비어 있어 Attendance에서 계산한 값 */
  rates?: Record<string, number>;
  /** 올해 상반기(1~6월) 출석 횟수 집계 */
  firstHalf?: HalfTermStats;
  /** 올해 하반기(7~12월) 출석 횟수 집계 */
  secondHalf?: HalfTermStats;
  /** 세션 전환 등으로 새 데이터를 불러오는 중 — 그리드를 살짝 흐리게 처리 */
  loading?: boolean;
}

export function RegistryTable({
  students,
  teachers,
  session,
  onSessionChange,
  rates,
  firstHalf,
  secondHalf,
  loading = false,
}: RegistryTableProps) {
  const [gradeFilter, setGradeFilter] = useState<GradeTab>("전체");
  const [nameQuery, setNameQuery] = useState("");
  const [sorting, setSorting] = useState<SortingState>([
    { id: "grade", desc: false },
    { id: "class", desc: false },
    { id: "name", desc: false },
  ]);

  const hasNewFamily = useMemo(() => students.some((s) => s.grade === "새친구"), [students]);

  // 출석 계산값을 행에 합친다 (위 RegistryRow 주석 참고 — 캐시 때문에 accessorFn 금지)
  const data = useMemo<RegistryRow[]>(
    () =>
      students.map((s) => ({
        ...s,
        rate1y: rates?.[s.id] ?? 0,
        attGrade: s.grade === "새친구" ? "새친구" : attendanceGrade(rates?.[s.id] ?? 0),
        h1Count: firstHalf?.counts[s.id] ?? 0,
        h2Count: secondHalf?.counts[s.id] ?? 0,
      })),
    [students, rates, firstHalf, secondHalf],
  );

  // 빈 값은 "—"로 표시하는 공통 셀
  const textCell = (v: unknown) => (v ? String(v) : "—");

  // 연락처 셀 — tel: 링크로 감싸 스마트폰에서 탭하면 바로 전화 연결.
  // 여러 번호가 든 칸은 각각 별도 링크로 처리하고(splitPhones가 쉼표·줄바꿈 모두 구분),
  // 하이픈이 없이 저장된 번호는 formatPhoneDisplay로 하이픈을 넣어 보여준다.
  // 시트 값 자체는 건드리지 않는다 — 표기만 화면에서 통일한다.
  const telCell = (v: unknown) => {
    const raw = v ? String(v).trim() : "";
    if (!raw) return "—";
    return splitPhones(raw)
      .map((part, idx) => (
        <Fragment key={idx}>
          {idx > 0 && ", "}
          <a
            href={`tel:${part.replace(/[^\d+]/g, "")}`}
            className="whitespace-nowrap font-medium text-teal no-underline hover:underline"
          >
            {formatPhoneDisplay(part)}
          </a>
        </Fragment>
      ));
  };

  // 반기 출석 셀 — "출석 횟수/그 반기 일요일 수". 분모를 흐리게 둬 앞의 실제 출석 수가 먼저 읽히게 한다.
  // 분모는 달력으로 미리 계산된 고정값이라, 반기가 진행돼도 8/11 → 8/12처럼 변하지 않는다.
  // (응답 전이거나 total 0인 비정상 상황에서만 "—")
  const halfCell = (count: number, stats?: HalfTermStats) => {
    if (!stats || stats.total === 0) return "—";
    return (
      <span className="tabular-nums font-medium text-ink">
        {count}
        <span className="font-normal text-ink/45">/{stats.total}</span>
      </span>
    );
  };

  // 출석등급 정렬 방향 — 같은 등급 안의 출석률 순서를 방향과 상관없이 높은 순으로 두는 데 쓴다
  const attGradeDesc = sorting.find((s) => s.id === "attendanceGrade")?.desc ?? false;

  const columns = useMemo<ColumnDef<RegistryRow>[]>(
    () => [
      { id: "번호", header: "번호", enableSorting: false, cell: () => null, meta: { sticky: "num", align: "center" } satisfies ColMeta },
      { accessorKey: "name", header: "이름", filterFn: "includesString", cell: (c) => textCell(c.getValue()), meta: { sticky: "name" } satisfies ColMeta },
      { accessorKey: "grade", header: "학년", sortingFn: gradeSort, filterFn: "equalsString", cell: (c) => textCell(c.getValue()), meta: { align: "center" } satisfies ColMeta },
      { accessorKey: "class", header: "반", sortingFn: classSort, cell: (c) => { const v = c.getValue<string>(); return v ? `${v}반` : "—"; }, meta: { align: "center" } satisfies ColMeta },
      { accessorKey: "gender", header: "성별", cell: (c) => textCell(c.getValue()), meta: { align: "center" } satisfies ColMeta },
      { accessorKey: "school", header: "학교", cell: (c) => textCell(c.getValue()), meta: { clamp: true, widthClass: "lg:max-w-36 lg:min-w-[100px]" } satisfies ColMeta },
      { accessorKey: "birthdate", header: "생년월일", cell: (c) => textCell(c.getValue()) },
      { accessorKey: "phone", header: "연락처", cell: (c) => telCell(c.getValue()) },
      { accessorKey: "parentPhone", header: "부모님 연락처", cell: (c) => telCell(c.getValue()) },
      { accessorKey: "address", header: "주소", cell: (c) => textCell(c.getValue()) },
      { accessorKey: "baptism", header: "세례", cell: (c) => textCell(c.getValue()), meta: { align: "center" } satisfies ColMeta },
      {
        id: "firstHalf",
        header: "상반기",
        // 정렬은 '출석 횟수' 기준(분모는 전원 동일하므로 비율 정렬과 결과가 같다)
        accessorKey: "h1Count",
        sortingFn: "basic",
        cell: (c) => halfCell(c.getValue<number>(), firstHalf),
        meta: { align: "center" } satisfies ColMeta,
      },
      {
        id: "secondHalf",
        header: "하반기",
        accessorKey: "h2Count",
        sortingFn: "basic",
        cell: (c) => halfCell(c.getValue<number>(), secondHalf),
        meta: { align: "center" } satisfies ColMeta,
      },
      {
        id: "attendanceRate",
        header: "출석률(1년기준)",
        // 시트 컬럼이 비어 있어 계산된 rates(id→%)에서 값을 가져온다. 기록 없으면 0%
        accessorKey: "rate1y",
        sortingFn: "basic",
        cell: (c) => (rates ? <RateBar value={c.getValue<number>()} /> : "—"),
        meta: { align: "center" } satisfies ColMeta,
      },
      {
        id: "attendanceGrade",
        header: "출석등급",
        // 표에 보이는 출석률(rate1y)로 계산 — 숫자와 등급이 항상 맞는다.
        // 출석률 응답 전·실패면 "—"이고 정렬도 끈다("—"뿐인 열을 정렬하면 새친구 행만 따로 움직인다).
        // 출석 기록이 0건(새 연도 시트 첫 주일 전, rates가 빈 객체)이면 전원 장결 — 목사님 요청(2026-12-09)
        accessorKey: "attGrade",
        sortingFn: makeAttGradeSort(attGradeDesc),
        enableSorting: !!rates,
        cell: (c) => (rates ? <GradeBadge grade={c.getValue<RegistryRow["attGrade"]>()} /> : "—"),
        meta: { align: "center" } satisfies ColMeta,
      },
      { accessorKey: "notes", header: "비고", cell: (c) => textCell(c.getValue()) },
    ],
    [rates, firstHalf, secondHalf, attGradeDesc],
  );

  const columnFilters = useMemo<ColumnFiltersState>(() => {
    const f: ColumnFiltersState = [];
    if (gradeFilter !== "전체") f.push({ id: "grade", value: gradeFilter });
    if (nameQuery.trim()) f.push({ id: "name", value: nameQuery.trim() });
    return f;
  }, [gradeFilter, nameQuery]);

  const table = useReactTable({
    data,
    columns,
    state: { sorting, columnFilters },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getFilteredRowModel: getFilteredRowModel(),
  });

  const rows = table.getRowModel().rows;

  // 필터/탭/검색/정렬이 바뀌면 그리드를 맨 위로 — 아래로 내려간 상태에서 결과가 바뀌어
  // 중간부터 보이는 어색함 방지 (스크롤 위치를 새 결과의 처음으로 리셋)
  const scrollRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: 0 });
  }, [gradeFilter, nameQuery, sorting]);

  // 선택된 학년(1/2/3)의 반별 담임·부담임(교사 반 배정), 새친구 탭은 새친구반 담당 — 컬럼 대신 상단 칩으로 표시.
  // 반 목록은 그 학년 학생들의 반 번호에서 뽑는다
  const classTeachers = useMemo(() => {
    if (gradeFilter === "전체") return [];
    if (gradeFilter === "새친구") {
      return [{ cls: "새친구반", teachers: newFamilyLabel(newFamilyTeachersOf(teachers)) }];
    }
    const classes = new Set<string>();
    for (const s of students) {
      if (s.grade === gradeFilter && s.class) classes.add(s.class);
    }
    return [...classes]
      .sort((a, b) => a.localeCompare(b, "ko", { numeric: true }))
      .map((cls) => ({
        cls: `${cls}반`,
        teachers: homeroomLabel(homeroomOf(teachers, gradeFilter, cls)),
      }));
  }, [students, teachers, gradeFilter]);

  const gradeTabs: GradeTab[] = hasNewFamily ? [...GRADE_TABS, "새친구"] : [...GRADE_TABS];

  // sticky 좌측 열 오프셋 (번호 폭과 이름의 left 값이 일치해야 함)
  // 배경색은 줄무늬(rowBg)와 맞춰야 하므로 여기서 지정하지 않고 셀에서 부여한다.
  // 마지막 고정열(이름)의 오른쪽 그림자 — 가로 스크롤 시 "여기부터 흐른다"는 경계 표시
  const stickyBody = (meta?: ColMeta) =>
    meta?.sticky === "num"
      ? "sticky left-0 z-10 w-[52px] min-w-[52px]"
      : meta?.sticky === "name"
        ? "sticky left-[52px] z-10 min-w-[92px] shadow-[6px_0_8px_-6px_rgba(30,34,51,0.14)]"
        : "";
  const stickyHead = (meta?: ColMeta) =>
    meta?.sticky === "num"
      ? "left-0 z-30 w-[52px] min-w-[52px]"
      : meta?.sticky === "name"
        ? "left-[52px] z-30 min-w-[92px] shadow-[6px_0_8px_-6px_rgba(30,34,51,0.14)]"
        : "z-20";

  return (
    <TooltipProvider>
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      {/* ── 통합 컨트롤바 ──
          모바일(<sm): 풀폭 세로 스택(세션 세그먼트 / 학년탭 가로스크롤 / 풀폭 검색 / 카운트).
          sm+: 기존 한 줄 인라인(세션 · 구분선 · 학년탭 · 우측 검색+카운트) */}
      <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:gap-x-3 sm:gap-y-2">
        {/* 세션 토글 — 세그먼트 컨트롤. 절대위치 썸이 좌우로 슬라이딩(학년 필터 칩과 구분) */}
        <div className="relative flex w-full rounded-full border border-ink/15 bg-ink/5 p-1 sm:w-auto">
          {/* 슬라이딩 썸 — 활성 세션에 따라 좌↔우로 이동 */}
          <span
            aria-hidden
            className={`pointer-events-none absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-ink shadow-sm transition-transform duration-300 ease-out ${
              session === "오후" ? "translate-x-full" : "translate-x-0"
            }`}
          />
          {(["오전", "오후"] as Session[]).map((s) => (
            <button
              key={s}
              type="button"
              onClick={() => onSessionChange(s)}
              className={`relative z-10 flex-1 rounded-full px-4 py-1 text-sm transition-colors sm:flex-none sm:min-w-[64px] ${
                s === session
                  ? "font-semibold text-paper"
                  : "font-medium text-ink/55 hover:text-ink"
              }`}
            >
              {s}반
            </button>
          ))}
        </div>

        <div className="hidden h-5 w-px bg-ink/15 sm:block" />

        {/* 학년 탭 — 모바일은 가로 스크롤 한 줄 */}
        <div className="flex w-full gap-1.5 overflow-x-auto [&::-webkit-scrollbar]:hidden sm:w-auto sm:flex-wrap sm:overflow-visible">
          {gradeTabs.map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={(e) => {
                setGradeFilter(tab);
                centerTab(e.currentTarget);
              }}
              className={`shrink-0 rounded-full px-3.5 py-1.5 text-sm ${
                tab === gradeFilter
                  ? "bg-ink font-semibold text-paper"
                  : "border border-ink/20 font-medium text-ink/60 hover:border-ink/45 hover:text-ink"
              }`}
            >
              {gradeTabLabel(tab)}
            </button>
          ))}
        </div>

        {/* 인원수 카운트 — PC(sm+)는 탭 우측에 강조 배지로 표시 */}
        <span className="hidden items-center whitespace-nowrap rounded-full bg-stamp/10 px-3 py-1 font-display text-sm font-semibold text-stamp sm:inline-flex">
          {session}반: {gradeTabLabel(gradeFilter)}&nbsp;
          <RollingNumber value={rows.length} className="font-bold" />명
        </span>

        {/* 검색 + 카운트(모바일) — 모바일 풀폭 세로, sm+ 우측 인라인 */}
        <div className="flex w-full flex-col gap-1 sm:ml-auto sm:w-auto sm:flex-row sm:items-center sm:gap-3">
          <div className="relative w-full sm:w-auto">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink/40" />
            <input
              value={nameQuery}
              onChange={(e) => setNameQuery(e.target.value)}
              placeholder="이름 검색"
              className="w-full rounded-full border border-ink/20 bg-paper py-1.5 pl-9 pr-9 text-sm text-ink placeholder:text-ink/40 focus:border-ink/45 focus:outline-none sm:w-48"
            />
            {nameQuery && (
              <button
                type="button"
                onClick={() => setNameQuery("")}
                aria-label="검색어 지우기"
                className="absolute right-2 top-1/2 flex size-6 -translate-y-1/2 items-center justify-center rounded-full text-ink/40 hover:bg-ink/8 hover:text-ink/70"
              >
                <X className="size-4" />
              </button>
            )}
          </div>
          <span className="inline-flex items-center self-start whitespace-nowrap rounded-full bg-stamp/10 px-3 py-1 font-display text-xs font-semibold text-stamp sm:hidden">
            {session}반: {gradeTabLabel(gradeFilter)}&nbsp;
            <RollingNumber value={rows.length} className="font-bold" />명
          </span>
        </div>
      </div>

      {/* ── 반별 담당교사 범례 칩 (특정 학년 선택 시에만) ── */}
      {classTeachers.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-ink/45">
            {gradeFilter === "새친구" ? "담당 교사" : "담임 및 부담임"}
          </span>
          {classTeachers.map((ct) => (
            <span
              key={ct.cls}
              className="inline-flex items-center gap-1.5 rounded-full border border-teal/30 bg-teal/8 px-3 py-1 text-xs"
            >
              <b className="font-semibold text-teal">{ct.cls}</b>
              <span className="text-ink/60">{ct.teachers}</span>
            </span>
          ))}
        </div>
      )}

      {/* ── sticky 스크롤 그리드 ── */}
      <div
        ref={scrollRef}
        className={`min-h-0 flex-1 overflow-auto rounded-xl border-[1.5px] border-ink/15 bg-paper transition-opacity duration-300 motion-reduce:transition-none ${
          loading ? "pointer-events-none opacity-50" : "opacity-100"
        }`}
      >
        <table className="w-full min-w-[1180px] border-separate border-spacing-0 text-sm">
          <thead>
            {table.getHeaderGroups().map((hg) => (
              <tr key={hg.id}>
                {hg.headers.map((header) => {
                  const meta = header.column.columnDef.meta as ColMeta | undefined;
                  const canSort = header.column.getCanSort();
                  const sorted = header.column.getIsSorted();
                  return (
                    <th
                      key={header.id}
                      className={`sticky top-0 border-b-2 border-ink bg-paper-deep px-3 py-2.5 font-display font-semibold whitespace-nowrap text-ink ${
                        meta?.align === "center" ? "text-center" : "text-left"
                      } ${stickyHead(meta)}`}
                    >
                      {canSort ? (
                        <button
                          type="button"
                          onClick={header.column.getToggleSortingHandler()}
                          className={`flex items-center gap-1 ${meta?.align === "center" ? "mx-auto" : ""}`}
                        >
                          {flexRender(header.column.columnDef.header, header.getContext())}
                          {sorted === "asc" ? (
                            <ChevronUp className="size-3.5" />
                          ) : sorted === "desc" ? (
                            <ChevronDown className="size-3.5" />
                          ) : (
                            <ChevronsUpDown className="size-3.5 text-ink/30" />
                          )}
                        </button>
                      ) : (
                        flexRender(header.column.columnDef.header, header.getContext())
                      )}
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td
                  colSpan={columns.length}
                  className="px-3 py-12 text-center text-ink/40"
                >
                  표시할 학생이 없습니다
                </td>
              </tr>
            ) : (
              rows.map((row, i) => {
                // 얼룩말 줄무늬 — 고정열은 같은 색을 직접 입혀야 가로 스크롤 시 뒤 내용이 비치지 않는다
                // (반투명 색을 쓰면 고정열 뒤로 내용이 비쳐 보임 → 불투명 토큰만 사용)
                const rowBg = i % 2 === 1 ? "bg-paper-deep" : "bg-paper";
                return (
                <tr
                  key={row.id}
                  className={`group transition-colors hover:bg-[color-mix(in_oklch,var(--ink)_7%,var(--paper))] ${rowBg}`}
                >
                  {row.getVisibleCells().map((cell) => {
                    const meta = cell.column.columnDef.meta as ColMeta | undefined;
                    const content =
                      cell.column.id === "번호"
                        ? String(i + 1).padStart(2, "0")
                        : flexRender(cell.column.columnDef.cell, cell.getContext());
                    // clamp 열(학교)의 원본 값 — lg에서 잘린 경우 hover 툴팁으로 전체 표시
                    const rawValue = meta?.clamp ? String(cell.getValue() ?? "") : "";
                    return (
                      <td
                        key={cell.id}
                        // clamp 열(학교): lg 이상에서만 폭 고정 + 2줄 말줄임. 좁은 화면은 전체 표시(nowrap)
                        className={`border-b border-ink/8 px-3 py-2 text-ink/80 ${
                          meta?.clamp
                            ? `whitespace-nowrap lg:whitespace-normal lg:align-middle ${meta.widthClass ?? "lg:max-w-36"}`
                            : "whitespace-nowrap"
                        } ${meta?.align === "center" ? "text-center" : "text-left"} ${stickyBody(meta)} ${
                          meta?.sticky
                            ? `${rowBg} group-hover:bg-[color-mix(in_oklch,var(--ink)_7%,var(--paper))]`
                            : ""
                        }`}
                      >
                        {meta?.clamp && rawValue ? (
                          <Tooltip>
                            <TooltipTrigger
                              render={<span className="wrap-break-word lg:line-clamp-2" />}
                            >
                              {content}
                            </TooltipTrigger>
                            <TooltipContent>{rawValue}</TooltipContent>
                          </Tooltip>
                        ) : (
                          content
                        )}
                      </td>
                    );
                  })}
                </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
    </TooltipProvider>
  );
}
