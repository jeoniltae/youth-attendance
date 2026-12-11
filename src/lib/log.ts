// API 오류 로그 — 오류 객체를 통째로 찍지 않는다.
// 구글 API 오류(Gaxios)는 요청 설정·본문을 품고 있어, 그대로 찍으면 저장하려던 학생 값이 Vercel 로그에 남는다.
// 원인 파악에 필요한 이름·메시지·코드·HTTP 상태만 남긴다.

export function logApiError(tag: string, error: unknown): void {
  if (error instanceof Error) {
    const e = error as Error & { code?: unknown; status?: unknown; response?: { status?: unknown } };
    console.error(tag, {
      name: e.name,
      message: e.message,
      code: e.code,
      status: e.status ?? e.response?.status,
    });
    return;
  }
  console.error(tag, typeof error);
}
