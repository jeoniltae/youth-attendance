// 전체 인원 출석 집계 일괄 계산 — 교적부(/registry)·교사 현황(/teachers) 컬럼용.
// /api/stats/member와 동일한 기준(세션 무관, 날짜 Set으로 하루 1회)을 Attendance 시트
// 1회 읽기로 전 인원에 적용한다(개별 호출 N번 방지).
//
// 반환하는 집계는 세 가지 — 분모(total)를 잡는 방식이 서로 다르다.
//   · 최근 1년 출석률(rates)  : 오늘 기준 1년 롤링 윈도. 분모는 '실제로 예배가 있던 주일 수'
//                               (= 출석 기록이 하나라도 있는 일요일 수).
//   · 올해 상반기(firstHalf)  : 1~6월. 분모는 그 구간의 '일요일 총 수'(고정)
//   · 올해 하반기(secondHalf) : 7~12월. 분모는 그 구간의 '일요일 총 수'(고정)
//
// 반기 분모를 기록 기반이 아니라 달력 기반으로 잡는 이유:
// 기록 기반이면 주가 지날 때마다 분모가 11 → 12 → 13처럼 늘어나서, 같은 사람의
// "8/11"이 다음 주에 "8/12"가 된다. 교적부는 반기 전체를 놓고 보는 화면이라
// 분모가 반기 내내 고정돼 있어야 읽힌다(이미 지난 주와 남은 주를 함께 본다).
// 출석은 일요일과 성탄절(12/25)에 체크하지만 집계는 일요일 기록만 센다(운영 방침).
// 그래서 일요일 수가 곧 그 반기의 예배 횟수이고, 평일 성탄절은 분자·분모 모두에 들어가지 않는다.
//
// 반기는 '올해'로 고정한다 — 이 앱은 1년 단위로 시트를 새로 만들어 운영하므로
// (docs/yearly-sheet-operation.md) 시트 내용이 곧 올해 기록이다.
//
// 집계 규칙(하루 1회·분모·구간)은 src/lib/attendance-count.ts에 있고, 교적부 엑셀 스크립트도 같은 함수를 쓴다.

import { NextRequest, NextResponse } from 'next/server';
import { countByMember, countServiceDays, ratesFromCounts, statsRanges } from '@/lib/attendance-count';
import { countSundays } from '@/lib/date';
import { readSheet, SHEET } from '@/lib/sheets';
import { requireRole } from '@/lib/auth';
import { logApiError } from '@/lib/log';

export async function GET(request: NextRequest) {
  const denied = await requireRole(request, ['registry', 'admin']);
  if (denied) return denied;

  try {
    // 한국 시간(UTC+9) 기준 오늘
    const nowStr = new Date(Date.now() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const { yearAgo, firstHalf: h1, secondHalf: h2 } = statsRanges(nowStr);

    const attendance = await readSheet(SHEET.ATTENDANCE);

    const total1y = countServiceDays(attendance, yearAgo, nowStr);
    const rates = ratesFromCounts(countByMember(attendance, yearAgo, nowStr), total1y);

    const firstHalf = {
      total: countSundays(h1.from, h1.to),
      counts: countByMember(attendance, h1.from, h1.to),
    };
    const secondHalf = {
      total: countSundays(h2.from, h2.to),
      counts: countByMember(attendance, h2.from, h2.to),
    };

    return NextResponse.json({ total1y, rates, firstHalf, secondHalf });
  } catch (error) {
    logApiError('[api/stats/rates][GET]', error);
    return NextResponse.json({ error: '서버 오류가 발생했습니다' }, { status: 500 });
  }
}
