"use client";
// React Query 클라이언트 프로바이더 — 모든 페이지에 QueryClient 공급

import { useState, type ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { ReactQueryDevtools } from "@tanstack/react-query-devtools";
import { ScrollToTopButton } from "@/components/common/ScrollToTopButton";

export function Providers({ children }: { children: ReactNode }) {
  const [queryClient] = useState(() => new QueryClient());

  return (
    <QueryClientProvider client={queryClient}>
      {children}
      <ScrollToTopButton />
      {/* 로고를 왼쪽 아래에 — 오른쪽 아래의 실행 취소 알림 버튼을 가리지 않게 (개발 서버에서만 보임) */}
      {process.env.NODE_ENV === "development" && (
        <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />
      )}
    </QueryClientProvider>
  );
}
