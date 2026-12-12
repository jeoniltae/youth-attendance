"use client";

// 렌더 오류 화면 — 화면을 그리다 예외가 나면 잠든 양을 보여 준다. 오류 내용은 화면에 쓰지 않는다(공개 저장소·서버 정보 노출 방지)

import Link from "next/link";
import { House, RotateCw } from "lucide-react";
import { ErrorScreen, errorActionPrimary, errorActionSecondary } from "@/components/common/ErrorScreen";

export default function ErrorPage({ unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  return (
    <ErrorScreen
      mood="asleep"
      kicker="ERROR · 일시적인 문제"
      title="잠깐 쉬는 중이에요"
      description="화면을 여는 중에 문제가 생겼어요. 잠시 뒤 다시 시도해 주세요. 계속 이러면 담당 선생님께 알려 주세요."
      actions={
        <>
          <button type="button" onClick={() => unstable_retry()} className={errorActionPrimary}>
            <RotateCw className="size-4" aria-hidden="true" />
            다시 시도
          </button>
          <Link href="/" className={errorActionSecondary}>
            <House className="size-4" aria-hidden="true" />
            출석 화면
          </Link>
        </>
      }
    />
  );
}
