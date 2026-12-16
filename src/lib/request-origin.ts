import "server-only";

import type { NextRequest } from "next/server";

/**
 * 解析当前请求的公网 Origin（适配 Netlify / Vercel / 反代环境）。
 * 优先级：x-forwarded-host + x-forwarded-proto > process.env.URL (Netlify 注入) > request.nextUrl.origin
 */
export function getPublicOrigin(request: NextRequest): string {
  const forwardedHost = request.headers
    .get("x-forwarded-host")
    ?.split(",")[0]
    ?.trim();
  const forwardedProto = request.headers
    .get("x-forwarded-proto")
    ?.split(",")[0]
    ?.trim();

  if (forwardedHost) {
    const proto =
      forwardedProto ||
      (forwardedHost.startsWith("localhost") ||
      forwardedHost.startsWith("127.0.0.1")
        ? "http"
        : "https");
    return `${proto}://${forwardedHost}`;
  }

  const netlifyUrl = process.env.URL?.trim();
  if (netlifyUrl && /^https?:\/\//i.test(netlifyUrl)) {
    try {
      return new URL(netlifyUrl).origin;
    } catch {
      // Ignore malformed env URL.
    }
  }

  return request.nextUrl.origin;
}

/** 构造基于公网 Origin 的绝对跳转 URL */
export function buildPublicUrl(request: NextRequest, path: string): URL {
  return new URL(path, getPublicOrigin(request));
}
