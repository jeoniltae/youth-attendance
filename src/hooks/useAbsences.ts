// 장결자 화면 집계 React Query 훅 — 인증 뒤에만 마운트되는 화면에서 쓴다

import { useQuery } from "@tanstack/react-query";
import { getAbsences } from "@/api/absences";
import type { Session } from "@/types";

export function useAbsences(session: Session) {
  return useQuery({
    queryKey: ["absences", session],
    queryFn: () => getAbsences(session),
  });
}
