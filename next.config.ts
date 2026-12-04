import type { NextConfig } from "next";
import { PHASE_DEVELOPMENT_SERVER } from "next/constants";

// *.local.tsx / *.local.ts 라우트(교적부·교사 현황·출석률 집계)는 개발 서버에서만 인식한다 —
// 운영 빌드는 이 확장자를 모르므로 라우트와 화면 코드가 아예 들어가지 않는다(404)
const BASE_EXTENSIONS = ["tsx", "ts", "jsx", "js"];

export default function nextConfig(phase: string): NextConfig {
  return {
    pageExtensions:
      phase === PHASE_DEVELOPMENT_SERVER
        ? ["local.tsx", "local.ts", ...BASE_EXTENSIONS]
        : BASE_EXTENSIONS,
  };
}
