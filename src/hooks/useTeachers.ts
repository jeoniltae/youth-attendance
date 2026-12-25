import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getTeachers,
  createTeacher,
  updateTeacher,
  deleteTeacher,
  type TeacherPayload,
} from "@/api/teachers";
import { PreviewYearError } from "@/api/http";
import type { Session, Teacher } from "@/types";

// enabled=false면 API 자체를 호출하지 않음 — 비인증 상태에서 화면 뒤에 실데이터가
// 미리 로드되는 것을 막기 위한 게이트.
// year: /members?year= 미리보기(읽기 전용) — 연도가 있을 때만 queryKey에 넣어 올해 명단 캐시와 섞이지 않게 한다
export function useTeachers(session: Session, enabled: boolean = true, year?: number) {
  const queryClient = useQueryClient();
  const queryKey = year === undefined ? (["teachers", session] as const) : (["teachers", session, year] as const);

  const query = useQuery({
    queryKey,
    queryFn: () => getTeachers(session, year),
    enabled,
    // 미리보기 연도에 시트가 없으면 재시도해도 같다 — 바로 안내 문구를 보인다
    retry: (count: number, error: Error) => !(error instanceof PreviewYearError) && count < 3,
  });

  // 명단 + 개인 출석 통계 캐시를 함께 무효화 — 삭제/재등록 시 ID가 재사용되면
  // 옛 통계(예: 삭제 전 출석 1회)가 캐시에 남아 새 인원에 잘못 표시되는 것을 방지.
  // roster도 함께 — 메인 출석부 반 머리 담임·부담임 칩이 교사 반 배정을 roster에서 읽는다
  const invalidateAll = () => {
    queryClient.invalidateQueries({ queryKey });
    queryClient.invalidateQueries({ queryKey: ["member-stats"] });
    queryClient.invalidateQueries({ queryKey: ["roster"] });
  };

  const createMutation = useMutation({
    mutationFn: (body: TeacherPayload) => createTeacher(body),
    onSuccess: invalidateAll,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...body }: Teacher) => updateTeacher(id, body),
    onSuccess: invalidateAll,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteTeacher,
    onSuccess: invalidateAll,
  });

  return {
    teachers: query.data?.teachers ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    create: createMutation.mutateAsync,
    update: updateMutation.mutateAsync,
    remove: deleteMutation.mutateAsync,
    isPending:
      createMutation.isPending || updateMutation.isPending || deleteMutation.isPending,
  };
}
