import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// *.local.tsx / *.local.ts 라우트(교적부·교사 현황·출석률 집계)는 개발 서버에서만 인식한다 —
// 운영 빌드는 이 확장자를 모르므로 라우트와 화면 코드가 아예 들어가지 않는다(404)
const BASE_EXTENSIONS = ["tsx", "ts", "jsx", "js"];

// 보안 헤더 — 다른 사이트에 끼워 넣기 금지, 다른 사이트로 주소 넘기지 않기, 파일 형식 위장 방지, 검색 노출 금지.
// robots.txt로 수집 자체를 막지 않는 이유: 사용 안내 링크의 카톡 미리보기가 수집기를 쓴다(noindex 헤더는 미리보기를 막지 않는다)
const SECURITY_HEADERS = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "no-referrer" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

export default function nextConfig(phase: string): NextConfig {
  return {
    pageExtensions:
      phase === PHASE_DEVELOPMENT_SERVER
        ? ["local.tsx", "local.ts", ...BASE_EXTENSIONS]
        : BASE_EXTENSIONS,
    async headers() {
      return [
        { source: "/:path*", headers: SECURITY_HEADERS },
        // 명단 응답이 브라우저·중간 캐시에 남지 않게
        { source: "/api/:path*", headers: [{ key: "Cache-Control", value: "no-store" }] },
      ];
    },
  };
}
