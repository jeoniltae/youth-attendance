import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getStudents,
  createStudent,
  updateStudent,
  deleteStudent,
  setStudentAbsence,
  type StudentPayload,
} from "@/api/students";
import { PreviewYearError } from "@/api/http";
import { setAbsenceMany } from "@/api/absences";
import type { Session, Student } from "@/types";

// 학생 명단·장결 여부가 바뀌면 함께 바뀌는 화면들의 캐시
const STUDENT_VIEWS = ["students", "absences", "roster", "birthdays", "stats", "notes-summary"];

// enabled=false면 API 자체를 호출하지 않음 — 비인증 상태에서 화면 뒤에 실데이터가
// 미리 로드되는 것을 막기 위한 게이트.
// year: /members?year= 미리보기(읽기 전용) — 연도가 있을 때만 queryKey에 넣어 올해 명단 캐시와 섞이지 않게 한다
export function useStudents(session: Session, enabled: boolean = true, year?: number) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: year === undefined ? ["students", session] : ["students", session, year],
    queryFn: () => getStudents(session, year),
    enabled,
    // 미리보기 연도에 시트가 없으면 재시도해도 같다 — 바로 안내 문구를 보인다
    retry: (count: number, error: Error) => !(error instanceof PreviewYearError) && count < 3,
  });

  // 명단 + 개인 출석 통계 캐시를 함께 무효화 — 삭제/재등록 시 ID가 재사용되면
  // 옛 통계(예: 삭제 전 출석 1회)가 캐시에 남아 새 인원에 잘못 표시되는 것을 방지
  const invalidateAll = () => {
    void refreshStudentViews();
    queryClient.invalidateQueries({ queryKey: ["member-stats"] });
  };
  // 지금 보지 않는 화면의 캐시는 지운다 — 무효화만 하면 이동한 직후 옛 명단이 잠깐 보인다
  const refreshStudentViews = () =>
    Promise.all(
      STUDENT_VIEWS.map((key) => {
        queryClient.removeQueries({ queryKey: [key], type: "inactive" });
        return queryClient.invalidateQueries({ queryKey: [key] });
      }),
    );

  const createMutation = useMutation({
    mutationFn: (body: StudentPayload & { allowSameName?: boolean }) => createStudent(body),
    onSuccess: invalidateAll,
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...body }: Student) => updateStudent(id, body),
    onSuccess: invalidateAll,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteStudent,
    onSuccess: invalidateAll,
  });

  // 새 명단을 받은 뒤에 끝난다 — 확인 창이 닫힐 때 목록과 인원수가 이미 바뀌어 있게 한다
  const absenceMutation = useMutation({
    mutationFn: setStudentAbsence,
    onSuccess: refreshStudentViews,
  });

  const absenceManyMutation = useMutation({
    mutationFn: setAbsenceMany,
    onSuccess: refreshStudentViews,
  });

  return {
    students: query.data?.students ?? [],
    isLoading: query.isLoading,
    isError: query.isError,
    error: query.error,
    create: createMutation.mutateAsync,
    update: updateMutation.mutateAsync,
    remove: deleteMutation.mutateAsync,
    setAbsence: absenceMutation.mutateAsync,
    setAbsenceMany: absenceManyMutation.mutateAsync,
    isPending:
      createMutation.isPending || updateMutation.isPending || deleteMutation.isPending,
  };
}
