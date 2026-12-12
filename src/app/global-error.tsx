"use client";

// 루트 레이아웃까지 깨졌을 때의 마지막 화면 — layout을 대신하므로 html·body·title을 직접 그린다
// 글꼴(next/font)은 layout에만 있어 여기서는 시스템 글꼴로 보인다. 거의 뜨지 않는 화면이라 받아들였다
// 오류 메시지는 화면에 쓰지 않고 digest만 작게, 메시지는 브라우저 콘솔에만 남긴다(error.tsx와 같음)

import "./globals.css";
import { useEffect } from "react";
import { ErrorScreen, errorActionPrimary, errorActionSecondary } from "@/components/common/ErrorScreen";

export default function GlobalError({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <html lang="ko">
      <body className="bg-paper text-ink">
        <title>잠시 문제가 생겼어요</title>
        <ErrorScreen
          mood="asleep"
          code="ERROR"
          label="일시적인 문제"
          title="잠깐 쉬는 중이에요"
          description="화면을 여는 중에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요. 계속 이러면 담당 선생님께 알려 주세요."
          errorId={error.digest}
          actions={
            <>
              <button type="button" onClick={() => unstable_retry()} className={errorActionPrimary}>
                다시 시도
              </button>
              {/* 레이아웃이 깨진 상태라 클라이언트 이동 대신 전체 새로 고침으로 처음부터 다시 연다 */}
              <a href="/" className={errorActionSecondary}>
                출석 화면
              </a>
            </>
          }
        />
      </body>
    </html>
  );
}
