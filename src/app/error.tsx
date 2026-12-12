"use client";

// 렌더 오류 화면 — 화면을 그리다 예외가 나면 잠든 양을 보여 준다. 오류 메시지는 화면에 쓰지 않고(공개 저장소·서버 정보 노출 방지)
// 서버 로그와 맞춰 볼 digest만 작게 보여 준다. 메시지는 개발자용으로 브라우저 콘솔에만 남긴다

import { useEffect } from "react";
import { House, RotateCw } from "lucide-react";
import { ErrorScreen, errorActionPrimary, errorActionSecondary } from "@/components/common/ErrorScreen";

export default function ErrorPage({ error, unstable_retry }: { error: Error & { digest?: string }; unstable_retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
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
            <RotateCw className="size-4" aria-hidden="true" />
            다시 시도
          </button>
          {/* next/link는 같은 주소(/)에서 난 오류면 오류 경계가 풀리지 않아 버튼이 먹지 않는다 — 전체 새로 고침으로 연다 */}
          <a href="/" className={errorActionSecondary}>
            <House className="size-4" aria-hidden="true" />
            출석 화면
          </a>
        </>
      }
    />
  );
}
