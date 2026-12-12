// 앱 전체 404 — 없는 주소와 운영 빌드의 개발 서버 전용 화면(/registry·/teachers)이 여기로 온다. 게이트 없는 공개 화면

import type { Metadata } from "next";
import Link from "next/link";
import { CircleHelp, House } from "lucide-react";
import { ErrorScreen, errorActionPrimary, errorActionSecondary } from "@/components/common/ErrorScreen";

// 탭 제목 — React <title> 요소는 운영 빌드에서 하이드레이션 뒤 루트 metadata 제목에 밀려 metadata로 지정한다
export const metadata: Metadata = { title: "페이지를 찾을 수 없어요" };

export default function NotFound() {
  return (
    <ErrorScreen
      mood="lost"
      code="404"
      label="페이지 없음"
      title="길을 잃었나 봐요"
      description="찾으시는 페이지가 없어요. 주소가 바뀌었거나 잘못 입력됐을 수 있어요. 함께 돌아가요."
      actions={
        <>
          <Link href="/" className={errorActionPrimary}>
            <House className="size-4" aria-hidden="true" />
            출석 화면
          </Link>
          <Link href="/guide" className={errorActionSecondary}>
            <CircleHelp className="size-4" aria-hidden="true" />
            사용 안내
          </Link>
        </>
      }
    />
  );
}
