// 메인 이름 검색 전체 화면 오버레이 — 항상 DOM에 두고 닫힌 상태는 잘라 숨김(clip-path)
//
// iOS는 사용자의 탭 처리 안에서 focus()한 입력칸에만 키보드를 연다. 그래서 오버레이를
// 미리 마운트해 두고, open()이 같은 동기 흐름 안에서 inert를 풀고 입력칸에 포커스한다.
// 닫힌 상태는 pointer-events:none + inert — 투명하게만 두면 보이지 않는 본문이 메인 탭을 가로챈다.
// 열기·닫기 움직임(clip-path·입력칸 이동·페이드)은 globals.css의 .search-overlay 규칙이 맡는다.
// 기기 뒤로가기(안드로이드 뒤로 버튼·iOS 가장자리 스와이프)로 닫히도록 열 때 같은 주소의 기록을 하나 쌓는다.

"use client";

import { useCallback, useEffect, useImperativeHandle, useMemo, useRef, useState, type PointerEvent, type Ref } from "react";
import { flushSync } from "react-dom";
import { Check, ChevronLeft, Lock, Search, X } from "lucide-react";
import { UndoToast } from "@/components/attendance/UndoToast";
import { normalizeQuery, searchMembers, type SearchItem, type SearchVariant } from "@/lib/name-search";
import type { Session } from "@/types";

export interface SearchOverlayHandle {
  /** 탭 처리 안에서 호출해야 iOS 키보드가 뜬다. from = 누른 요소(열림 시작 모양) */
  open: (from: HTMLElement) => void;
}

interface SearchOverlayProps {
  ref?: Ref<SearchOverlayHandle>;
  session: Session;
  items: SearchItem[];
  attendedIds: Set<string>;
  attended: number;
  total: number;
  /** false면 지난 예배 조회 중 — 탭해도 아무 일 없음 */
  checkable: boolean;
  /** 출석 토글. 토글할 수 없는 대상(ID 없는 확인 필요 인원 등)이면 false */
  onToggle: (id: string) => boolean;
}

interface ToastState {
  seq: number;
  id: string;
  name: string;
  nowOn: boolean;
  /** 해제 전 방금 체크 목록에 있었는지 — 되돌리면 다시 넣는다 */
  wasRecent: boolean;
}

/** 닫힌 모양 — 누른 요소 자리의 clip, 입력칸 줄을 그 자리까지 내린 거리, 입력칸 좌우 여백 */
interface Origin {
  clip: string;
  dy: number;
  ml: number;
  mr: number;
}

const INITIAL_ORIGIN: Origin = { clip: "inset(0px 0px 100% 0px)", dy: 0, ml: 0, mr: 0 };
const OPEN_CLIP = "inset(0px 0px 0px 0px round 0px)";
const FIELD_HEIGHT = 48;
const STAMP = "animate-[stamp-down_320ms_ease-out] motion-reduce:animate-none";
const RECENT_MAX = 6;

const NAME_COLOR: Record<SearchVariant, string> = {
  grade: "text-ink",
  teacher: "text-teal",
  newFamily: "text-gold",
  incomplete: "text-celebrate",
};

// 결과 줄 오른쪽 상태 표시
function StatusBadge({ attended, locked, stamp = false }: { attended: boolean; locked: boolean; stamp?: boolean }) {
  if (attended) {
    return (
      <span
        className={`inline-flex shrink-0 rotate-[-1.5deg] items-center gap-1 rounded-lg bg-stamp px-3 py-1.5 text-sm font-semibold text-stamp-foreground ${locked ? "opacity-70 grayscale" : ""} ${stamp ? STAMP : ""}`}
      >
        출석 <Check className="size-3.5" strokeWidth={3} />
      </span>
    );
  }
  if (locked) {
    return (
      <span className="inline-flex shrink-0 items-center gap-1 rounded-lg border-[1.5px] border-ink/12 px-3 py-1.5 text-sm text-ink/35">
        <Lock className="size-3" strokeWidth={2.5} /> 잠김
      </span>
    );
  }
  return (
    <span className="shrink-0 rounded-lg border-[1.5px] border-ink/25 px-3 py-1.5 text-sm font-medium">체크</span>
  );
}

// 누른 요소 자리로 닫힌 모양을 잰다. 입력칸 줄·← 버튼은 세로로만 움직이므로 가로 위치는
// 그대로 재고, 세로는 transform에 영향받지 않는 offsetTop으로 원래 자리를 구한다
function measureOrigin(root: HTMLElement, row: HTMLElement, back: HTMLElement, from: HTMLElement): Origin {
  const box = root.getBoundingClientRect();
  const r = from.getBoundingClientRect();
  const clip = `inset(${r.top}px ${box.width - r.right}px ${box.height - r.bottom}px ${r.left}px round ${r.height / 2}px)`;
  const dy = r.top + (r.height - FIELD_HEIGHT) / 2 - row.offsetTop;
  // 좁은 떠 있는 버튼에서는 입력칸 폭을 맞추지 않는다 (원 안에 입력칸 일부만 보임)
  if (r.width < 120) return { clip, dy, ml: 0, mr: 0 };
  const fieldLeft = back.getBoundingClientRect().right + 6;
  const fieldRight = row.getBoundingClientRect().right;
  return { clip, dy, ml: r.left - fieldLeft, mr: fieldRight - r.right };
}

// 결과·취소 버튼이 입력칸 포커스를 가져가지 않게 — 키보드가 내려가지 않는다
const keepFocus = (e: PointerEvent) => e.preventDefault();

export function SearchOverlay({
  ref,
  session,
  items,
  attendedIds,
  attended,
  total,
  checkable,
  onToggle,
}: SearchOverlayProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const backRef = useRef<HTMLButtonElement>(null);
  const [open, setOpen] = useState(false);
  const [origin, setOrigin] = useState<Origin>(INITIAL_ORIGIN);
  const [instant, setInstant] = useState(false);
  /** 내가 방금 체크한 사람 — 방금 체크 새 줄 등장·도장을 이 줄에만 */
  const [justChecked, setJustChecked] = useState<string | null>(null);
  /** 켜면 결과에서 출석한 사람을 숨긴다 — 닫으면 꺼진다 */
  const [absentOnly, setAbsentOnly] = useState(false);
  /** 열 때 쌓은 기록이 아직 남아 있는지 — 닫을 때 한 번만 걷어낸다 */
  const pushedRef = useRef(false);
  /** ←가 부른 history.back()의 popstate가 아직 안 왔는지 — 그 신호로 새로 연 오버레이를 닫지 않게 */
  const backPendingRef = useRef(false);
  /** 뒤로가기가 끝나기 전에 다시 열었으면, 그 popstate가 온 뒤에 기록을 쌓는다 */
  const pushAfterBackRef = useRef(false);
  const [query, setQuery] = useState("");
  const [recent, setRecent] = useState<string[]>([]);
  const [toast, setToast] = useState<ToastState | null>(null);

  useImperativeHandle(ref, () => ({
    open: (from) => {
      const root = rootRef.current;
      const input = inputRef.current;
      const row = rowRef.current;
      const back = backRef.current;
      if (!root || !input || !row || !back) return;
      // 시작 모양을 전환 없이 먼저 반영 (열기 바·떠 있는 버튼마다 자리가 다르다)
      flushSync(() => {
        setOrigin(measureOrigin(root, row, back, from));
        setInstant(true);
      });
      root.getBoundingClientRect();
      // 렌더를 기다리지 않고 바로 — 다음 렌더 뒤에 포커스하면 iOS에서 키보드가 안 뜰 수 있다
      root.inert = false;
      root.style.visibility = "visible";
      input.focus({ preventScroll: true });
      setInstant(false);
      setOpen(true);
      if (backPendingRef.current) pushAfterBackRef.current = true;
      else if (!pushedRef.current) pushEntry();
    },
  }));

  // 열려 있는 동안 메인(배경) 스크롤 잠금 — 스크롤 위치는 건드리지 않는다
  useEffect(() => {
    if (!open) return;
    const html = document.documentElement;
    const prev = html.style.overflow;
    html.style.overflow = "hidden";
    return () => {
      html.style.overflow = prev;
    };
  }, [open]);

  // 기기 뒤로가기 — 쌓아 둔 기록이 빠지면 오버레이만 닫는다 (←가 부른 back()이면 이미 닫힘)
  const finishCloseRef = useRef<() => void>(() => {});
  useEffect(() => {
    finishCloseRef.current = finishClose;
  });
  useEffect(() => {
    const onPopState = () => {
      if (backPendingRef.current) {
        backPendingRef.current = false;
        if (pushAfterBackRef.current) {
          pushAfterBackRef.current = false;
          pushEntry();
        }
        return;
      }
      if (!pushedRef.current) return;
      pushedRef.current = false;
      finishCloseRef.current();
    };
    window.addEventListener("popstate", onPopState);
    return () => {
      window.removeEventListener("popstate", onPopState);
      // 열린 채 사라지면(예: 폴링 실패로 메인이 오류 화면) 쌓아 둔 기록을 걷어낸다 — 다음 뒤로가기가 헛돌지 않게
      if (pushedRef.current) {
        pushedRef.current = false;
        window.history.back();
      }
    };
  }, []);

  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const matched = useMemo(() => searchMembers(items, query), [items, query]);
  const results = absentOnly ? matched.filter((r) => !attendedIds.has(r.id)) : matched;
  const hasQuery = normalizeQuery(query) !== "";
  const recentItems = recent.map((id) => byId.get(id)).filter((item): item is SearchItem => !!item);

  const clearToast = useCallback(() => setToast(null), []);

  function refocus() {
    inputRef.current?.focus({ preventScroll: true });
  }

  // 주소는 그대로 — Next 라우터가 자기 기록 상태를 복사해 넣고, 돌아올 때 화면을 다시 만들지 않는다
  function pushEntry() {
    window.history.pushState({ nameSearch: true }, "");
    pushedRef.current = true;
  }

  // ←로 닫으면 쌓아 둔 기록도 걷어낸다 — 안 그러면 다음 뒤로가기가 한 번 헛돈다
  function close() {
    if (pushedRef.current) {
      pushedRef.current = false;
      backPendingRef.current = true;
      window.history.back();
    }
    finishClose();
  }

  function finishClose() {
    pushAfterBackRef.current = false;
    inputRef.current?.blur();
    setOpen(false);
    setQuery("");
    setRecent([]);
    setToast(null);
    setJustChecked(null);
    setAbsentOnly(false);
  }

  // 체크(출석)면 검색어를 비우고 방금 체크에 올린다 — 다음 이름을 바로 칠 수 있게.
  // 해제면 검색어를 그대로 둔다 — 잘못 누른 걸 같은 자리에서 바로 고칠 수 있게.
  function tap(item: SearchItem) {
    if (!checkable) return;
    const wasAttended = attendedIds.has(item.id);
    if (!onToggle(item.id)) return;
    if (wasAttended) {
      setRecent((list) => list.filter((id) => id !== item.id));
    } else {
      setQuery("");
      setRecent((list) => [item.id, ...list.filter((id) => id !== item.id)].slice(0, RECENT_MAX));
      setJustChecked(item.id);
    }
    const wasRecent = recent.includes(item.id);
    setToast((prev) => ({ seq: (prev?.seq ?? 0) + 1, id: item.id, name: item.name, nowOn: !wasAttended, wasRecent }));
    refocus();
  }

  // 체크 직후 상태 그대로일 때만 되돌린다 — 그 사이 다른 교사·폴링이 바꿨으면 지금 상태를 뒤집는 건 반대 동작이다
  function undo() {
    if (!toast) return;
    if (attendedIds.has(toast.id) === toast.nowOn) {
      // 잠겨서 못 되돌리면 알림을 남겨 둔다 (5초 뒤 사라짐)
      if (!onToggle(toast.id)) return;
      if (toast.nowOn) setRecent((list) => list.filter((id) => id !== toast.id));
      else if (toast.wasRecent) setRecent((list) => [toast.id, ...list.filter((id) => id !== toast.id)].slice(0, RECENT_MAX));
    }
    setToast(null);
    refocus();
  }

  return (
    <div
      ref={rootRef}
      role="dialog"
      aria-modal="true"
      aria-label="이름 검색"
      aria-hidden={!open}
      inert={!open}
      data-open={open ? "" : undefined}
      data-instant={instant ? "" : undefined}
      className={`search-overlay fixed inset-0 z-50 flex flex-col gap-2.5 bg-paper px-3 pt-3 ${open ? "" : "pointer-events-none"}`}
      style={{ clipPath: open ? OPEN_CLIP : origin.clip, visibility: open ? "visible" : "hidden" }}
    >
      <div
        ref={rowRef}
        className="search-row mx-auto flex w-full max-w-3xl items-center gap-1.5"
        style={{ transform: open ? "none" : `translateY(${origin.dy}px)` }}
      >
        <button
          ref={backRef}
          type="button"
          aria-label="검색 닫기"
          onClick={close}
          className="search-fade flex size-11 shrink-0 items-center justify-center rounded-full text-ink"
        >
          <ChevronLeft className="size-6" />
        </button>
        <label
          className="search-field flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full border-[1.5px] border-stamp bg-white pr-1 pl-3.5 text-stamp"
          style={open ? undefined : { marginLeft: origin.ml, marginRight: origin.mr }}
        >
          <Search className="size-5 shrink-0" />
          <input
            ref={inputRef}
            aria-label="이름 검색"
            placeholder="이름 · 초성 (ㅎㄱㄷ)"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoComplete="off"
            enterKeyHint="search"
            className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-ink/45"
          />
          {query && (
            <button
              type="button"
              aria-label="검색어 지우기"
              onPointerDown={keepFocus}
              onClick={() => {
                setQuery("");
                refocus();
              }}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-ink/8 text-ink"
            >
              <X className="size-4" strokeWidth={2.5} />
            </button>
          )}
        </label>
      </div>

      <div className="search-fade mx-auto flex w-full max-w-3xl items-center justify-between gap-2 px-1">
        <p className="text-sm font-semibold">
          <span className="text-ink/60">{session} 예배 · 출석</span>{" "}
          <span className="font-display tabular-nums">
            {attended} / {total}
          </span>
        </p>
        <button
          type="button"
          aria-pressed={absentOnly}
          onPointerDown={keepFocus}
          onClick={() => setAbsentOnly((on) => !on)}
          className={`min-h-9 shrink-0 rounded-full border px-3 text-[13px] font-semibold transition-colors motion-reduce:transition-none ${
            absentOnly ? "border-ink bg-ink text-paper" : "border-ink/25 bg-white text-ink"
          }`}
        >
          미출석만
        </button>
      </div>

      <div className="search-fade mx-auto w-full max-w-3xl flex-1 overflow-y-auto overscroll-contain pb-28">
        {hasQuery ? (
          <>
            <p className="px-1.5 pt-1 pb-1.5 text-sm font-semibold text-ink/70">검색 결과 {results.length}명</p>
            {results.length === 0 ? (
              <p className="px-2 py-7 text-center text-sm text-ink/70">
                {matched.length === 0
                  ? `“${query.trim()}”와 맞는 이름이 없어요`
                  : `“${query.trim()}”와 맞는 사람은 모두 출석했어요`}
              </p>
            ) : (
              <ul className="border-t border-ink/10">
                {results.map((r) => {
                  const isOn = attendedIds.has(r.id);
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        aria-pressed={isOn}
                        aria-disabled={!checkable}
                        onPointerDown={keepFocus}
                        onClick={() => tap(r)}
                        className="flex min-h-15 w-full items-center gap-3 border-b border-ink/10 py-2 pr-1.5 pl-3.5 text-left aria-disabled:cursor-not-allowed"
                      >
                        <span className="min-w-0 flex-1">
                          <b className={`block text-[17px] font-semibold ${NAME_COLOR[r.variant]}`}>
                            {r.pre}
                            <mark className="rounded-[3px] bg-stamp/20 text-inherit">{r.hit}</mark>
                            {r.post}
                          </b>
                          <small className="text-[13px] text-ink/70">{r.where}</small>
                        </span>
                        <StatusBadge attended={isOn} locked={!checkable} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </>
        ) : recentItems.length > 0 ? (
          <>
            <p className="px-1.5 pt-1 pb-1.5 text-sm font-semibold text-ink/70">방금 체크 {recentItems.length}명</p>
            <ul className="border-t border-ink/10">
              {recentItems.map((item) => (
                <li
                  key={item.id}
                  className={`flex min-h-13 items-center gap-3 overflow-hidden border-b border-ink/10 py-1 pr-1 pl-3.5 ${
                    item.id === justChecked
                      ? "animate-[recent-in_220ms_cubic-bezier(0.2,0.8,0.2,1)] motion-reduce:animate-none"
                      : ""
                  }`}
                >
                  <span className="min-w-0 flex-1 truncate">
                    <b className="text-base font-semibold">{item.name}</b>{" "}
                    <small className="text-[13px] text-ink/70">{item.where}</small>
                  </span>
                  <StatusBadge attended={attendedIds.has(item.id)} locked={!checkable} stamp={item.id === justChecked} />
                  {/* 지금 출석인 사람만 취소 — 그 사이 다른 교사가 해제했으면 누르는 순간 출석이 되므로 숨긴다 */}
                  {checkable && attendedIds.has(item.id) && (
                    <button
                      type="button"
                      aria-label={`${item.name} 출석 취소`}
                      onPointerDown={keepFocus}
                      onClick={() => tap(item)}
                      className="min-h-11 shrink-0 px-2.5 text-[13px] font-semibold underline"
                    >
                      취소
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="px-4 pt-14 text-center text-[15px] font-semibold">
            이름이나 초성을 입력하세요
            <br />
            <span className="text-sm font-normal text-ink/65">예: ㅎㄱㄷ · 홍ㄱ · 길동</span>
          </p>
        )}
      </div>

      {open && toast && (
        <UndoToast
          key={toast.seq}
          name={toast.name}
          text={toast.nowOn ? "출석" : "출석 취소"}
          actionLabel={toast.nowOn ? "실행 취소" : "되돌리기"}
          onAction={undo}
          onDone={clearToast}
        />
      )}
    </div>
  );
}
