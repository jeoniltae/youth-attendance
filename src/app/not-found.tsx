// 앱 전체 404 — 없는 주소와 운영 빌드의 개발 서버 전용 화면(/registry·/teachers)이 여기로 온다. 게이트 없는 공개 화면

import Link from "next/link";
import { CircleHelp, House } from "lucide-react";
import { ErrorScreen, errorActionPrimary, errorActionSecondary } from "@/components/common/ErrorScreen";

export default function NotFound() {
  return (
    <>
      <title>페이지를 찾을 수 없어요</title>
      <ErrorScreen
        mood="lost"
        kicker="404 · 페이지 없음"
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
    </>
  );
}
