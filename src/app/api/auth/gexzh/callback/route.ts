import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { NextRequest, NextResponse, connection } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/crypto";
import {
  GEXZH_ISSUER,
  consumeOAuthStateOnce,
  exchangeGexzhCode,
  fetchGexzhDiscovery,
  fetchGexzhUserInfo,
  getGexzhEnvConfig,
  sanitizeReturnTo,
  verifyGexzhIdToken,
} from "@/lib/gexzh/oidc";
import { buildPublicUrl, getPublicOrigin } from "@/lib/request-origin";

const COOKIE_NAME = "gexzh_oauth_transaction";

interface GexzhOAuthTransaction {
  mode: "login" | "bind";
  userId: string | null;
  state: string;
  nonce: string;
  verifier: string;
  scope?: string;
  redirectUri?: string;
  returnTo?: string;
  createdAt: number;
}

type PendingCookie = {
  name: string;
  value: string;
  options?: CookieOptions;
};

function resolveRedirectUri(
  request: NextRequest,
  configuredRedirectUri: string,
  transaction?: GexzhOAuthTransaction
): string {
  if (transaction?.redirectUri) return transaction.redirectUri;
  if (configuredRedirectUri) return configuredRedirectUri;
  return new URL(
    "/api/auth/gexzh/callback",
    getPublicOrigin(request)
  ).toString();
}

function safeCompare(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function appendQueryParam(
  relativePath: string,
  key: string,
  value: string
): string {
  const url = new URL(relativePath, "https://local.invalid");
  url.searchParams.set(key, value);
  return `${url.pathname}${url.search}${url.hash}`;
}

function buildRedirectWithCookies(
  request: NextRequest,
  relativeTarget: string,
  pendingCookies: Map<string, PendingCookie>
) {
  const safePath = sanitizeReturnTo(relativeTarget, "/login");
  const response = NextResponse.redirect(buildPublicUrl(request, safePath));
  const isProd = process.env.NODE_ENV === "production";

  for (const { name, value, options } of pendingCookies.values()) {
    const restOptions = { ...(options ?? {}) };
    // 严格保持 host-only 会话：禁止显式写入 domain
    delete restOptions.domain;
    response.cookies.set(name, value, {
      ...restOptions,
      path: restOptions.path || "/",
      sameSite: "lax",
      secure: isProd,
    });
  }

  // 清理本次 OAuth 事务 Cookie
  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: isProd,
    sameSite: "lax",
    path: "/api/auth/gexzh",
    maxAge: 0,
  });

  return response;
}

function buildInitialNickname(sub: string, rawNickname?: string): string {
  const cleaned = (rawNickname ?? "").trim().slice(0, 30);
  if (cleaned.length >= 2) return cleaned;
  const suffix = createHash("sha256").update(sub).digest("hex").slice(0, 6);
  return `鸽友_${suffix}`;
}

function buildSyntheticEmail(sub: string): string {
  const hash = createHash("sha256")
    .update(`${GEXZH_ISSUER}:${sub}`)
    .digest("hex")
    .slice(0, 24);
  return `gexzh_${hash}@gexzh.campus.local`;
}

export async function GET(request: NextRequest) {
  await connection();

  const pendingCookies = new Map<string, PendingCookie>();
  let fallbackBase = "/login";

  try {
    const cookie = request.cookies.get(COOKIE_NAME)?.value;
    if (!cookie) {
      return buildRedirectWithCookies(
        request,
        "/login?gexzh=oauth_error",
        pendingCookies
      );
    }

    const transaction = JSON.parse(
      decryptToken(cookie)
    ) as GexzhOAuthTransaction;

    const mode = transaction.mode === "bind" ? "bind" : "login";
    const defaultReturnTo = mode === "bind" ? "/profile" : "/";
    const returnTo = sanitizeReturnTo(transaction.returnTo, defaultReturnTo);
    fallbackBase = mode === "bind" ? "/profile" : "/login";

    if (
      !transaction.state ||
      !transaction.nonce ||
      !transaction.verifier ||
      !transaction.createdAt ||
      !Number.isFinite(transaction.createdAt) ||
      Date.now() - transaction.createdAt > 10 * 60 * 1000 ||
      transaction.createdAt > Date.now() + 30 * 1000
    ) {
      return buildRedirectWithCookies(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error"),
        pendingCookies
      );
    }

    // 校验 state
    const returnedState = request.nextUrl.searchParams.get("state");
    if (!returnedState || !safeCompare(returnedState, transaction.state)) {
      return buildRedirectWithCookies(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error"),
        pendingCookies
      );
    }

    // 防重复提交 / 重放
    if (!consumeOAuthStateOnce(transaction.state)) {
      return buildRedirectWithCookies(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error"),
        pendingCookies
      );
    }

    // 校验发行方 iss（回调若携带 iss 必须严格等于 https://gexzh.com）
    const returnedIss = request.nextUrl.searchParams.get("iss");
    if (returnedIss !== null && returnedIss !== GEXZH_ISSUER) {
      return buildRedirectWithCookies(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error"),
        pendingCookies
      );
    }

    // 用户取消授权时清理本次尝试并恢复原页面（不覆盖原页 URL 路径）
    if (request.nextUrl.searchParams.has("error")) {
      const cancelTarget =
        mode === "bind"
          ? "/profile?gexzh=denied"
          : returnTo === "/"
            ? "/login?gexzh=denied"
            : returnTo;
      return buildRedirectWithCookies(request, cancelTarget, pendingCookies);
    }

    const code = request.nextUrl.searchParams.get("code");
    if (!code) {
      return buildRedirectWithCookies(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error"),
        pendingCookies
      );
    }

    const envConfig = getGexzhEnvConfig();
    if (!envConfig.clientId || !envConfig.clientSecret) {
      return buildRedirectWithCookies(
        request,
        appendQueryParam(fallbackBase, "gexzh", "missing_config"),
        pendingCookies
      );
    }

    // 直接将 Supabase SSR 客户端绑定到当前请求与即将返回的 Redirect Response
    const supabaseAuth = createServerClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
      {
        cookies: {
          getAll() {
            return request.cookies.getAll();
          },
          setAll(cookiesToSet) {
            for (const item of cookiesToSet) {
              request.cookies.set(item.name, item.value);
              pendingCookies.set(item.name, item);
            }
          },
        },
      }
    );

    // 绑定模式必须确认当前会话仍是发起绑定的同一个校园账号
    if (mode === "bind") {
      const {
        data: { user },
        error: authError,
      } = await supabaseAuth.auth.getUser();

      if (
        authError ||
        !user ||
        !transaction.userId ||
        user.id !== transaction.userId
      ) {
        return buildRedirectWithCookies(
          request,
          "/profile?gexzh=session_mismatch",
          pendingCookies
        );
      }
    }

    const discovery = await fetchGexzhDiscovery();

    // 若发现文档声明支持 RFC 9207 authorization_response_iss_parameter_supported，则强制要求回调包含匹配的 iss
    if (
      discovery.authorization_response_iss_parameter_supported &&
      returnedIss !== GEXZH_ISSUER
    ) {
      throw new Error("Missing or mismatched iss parameter in Gexzh callback.");
    }

    const redirectUri = resolveRedirectUri(
      request,
      envConfig.redirectUri,
      transaction
    );

    const tokens = await exchangeGexzhCode({
      tokenEndpoint: discovery.token_endpoint,
      clientId: envConfig.clientId,
      clientSecret: envConfig.clientSecret,
      code,
      redirectUri,
      codeVerifier: transaction.verifier,
    });

    if (!tokens.id_token) {
      throw new Error("Invalid Gexzh token response: missing id_token.");
    }

    const claims = await verifyGexzhIdToken({
      idToken: tokens.id_token,
      jwksUri: discovery.jwks_uri,
      expectedClientId: envConfig.clientId,
      expectedNonce: transaction.nonce,
    });

    const gexzhSub = claims.sub.trim();
    // 使用 iss + sub 组合标识账号（同时向后兼容仅存 sub 的历史记录）
    const canonicalProviderUserId = `${GEXZH_ISSUER}|${gexzhSub}`;

    let displayNickname =
      claims.nickname || claims.name || claims.preferred_username;

    // 仅在获批且请求了 profile 权限时按需读取 userinfo 并比对 sub
    const requestedScopes = (transaction.scope || "").split(/\s+/);
    if (
      !displayNickname &&
      requestedScopes.includes("profile") &&
      tokens.access_token &&
      discovery.userinfo_endpoint
    ) {
      const userInfo = await fetchGexzhUserInfo({
        userinfoEndpoint: discovery.userinfo_endpoint,
        accessToken: tokens.access_token,
        expectedSub: gexzhSub,
      });
      if (userInfo?.nickname) {
        displayNickname = userInfo.nickname;
      }
    }

    const supabaseAdmin = createAdminClient();

    const expiresAt =
      typeof tokens.expires_in === "number" &&
      Number.isFinite(tokens.expires_in) &&
      tokens.expires_in > 0
        ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
        : null;

    const encryptedAccessToken = encryptToken(
      tokens.access_token || tokens.id_token
    );
    const encryptedRefreshToken = tokens.refresh_token
      ? encryptToken(tokens.refresh_token)
      : null;

    // 查询该 (iss, sub) 是否已绑定过本站账号（不按昵称合并同名账号）
    const { data: existingRows, error: lookupError } = await supabaseAdmin
      .from("provider_connections")
      .select("user_id, provider_user_id")
      .eq("provider", "gexzh")
      .in("provider_user_id", [canonicalProviderUserId, gexzhSub])
      .limit(1);

    if (lookupError) {
      throw new Error("Unable to query Gexzh binding.");
    }

    const existingBySub = existingRows?.[0] ?? null;

    // ============ 分支 1：老用户绑定模式 ============
    if (mode === "bind") {
      const currentUserId = transaction.userId as string;

      if (existingBySub && existingBySub.user_id !== currentUserId) {
        return buildRedirectWithCookies(
          request,
          "/profile?gexzh=already_bound",
          pendingCookies
        );
      }

      const { error: bindError } = await supabaseAdmin
        .from("provider_connections")
        .upsert(
          {
            user_id: currentUserId,
            provider: "gexzh",
            provider_user_id: canonicalProviderUserId,
            encrypted_access_token: encryptedAccessToken,
            encrypted_refresh_token: encryptedRefreshToken,
            expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,provider" }
        );

      if (bindError) {
        throw new Error("Unable to save Gexzh binding.");
      }

      // 绑定鸽小站直接免学籍认证
      await supabaseAdmin
        .from("profiles")
        .update({ student_verification_status: "verified" })
        .eq("user_id", currentUserId);

      return buildRedirectWithCookies(
        request,
        "/profile?gexzh=connected",
        pendingCookies
      );
    }

    // ============ 分支 2：鸽小站一键登录模式 ============
    let targetUserId: string;
    let targetEmail: string;
    let isNewUser = false;

    if (existingBySub?.user_id) {
      targetUserId = existingBySub.user_id;

      const { data: existingAuthUser, error: getUserError } =
        await supabaseAdmin.auth.admin.getUserById(targetUserId);

      if (getUserError || !existingAuthUser?.user?.email) {
        throw new Error("Bound campus account not found.");
      }

      targetEmail = existingAuthUser.user.email;

      await supabaseAdmin
        .from("provider_connections")
        .update({
          provider_user_id: canonicalProviderUserId,
          encrypted_access_token: encryptedAccessToken,
          encrypted_refresh_token: encryptedRefreshToken,
          expires_at: expiresAt,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", targetUserId)
        .eq("provider", "gexzh");

      await supabaseAdmin
        .from("profiles")
        .update({ student_verification_status: "verified" })
        .eq("user_id", targetUserId);
    } else {
      // 全新用户：不自动合并任何同名账号，创建独立账号并免学籍认证
      isNewUser = true;
      targetEmail = buildSyntheticEmail(gexzhSub);
      const randomPassword = randomBytes(32).toString("base64url");
      const initialNickname = buildInitialNickname(gexzhSub, displayNickname);

      const { data: created, error: createError } =
        await supabaseAdmin.auth.admin.createUser({
          email: targetEmail,
          password: randomPassword,
          email_confirm: true,
          user_metadata: {
            display_name: initialNickname,
            class_name: "鸽小站认证",
            academic_program: "mainland_gaokao",
            auth_provider: "gexzh",
          },
        });

      if (createError || !created?.user) {
        throw new Error("Unable to create user for Gexzh login.");
      }

      targetUserId = created.user.id;

      await supabaseAdmin
        .from("profiles")
        .update({ student_verification_status: "verified" })
        .eq("user_id", targetUserId);

      const { error: linkError } = await supabaseAdmin
        .from("provider_connections")
        .upsert(
          {
            user_id: targetUserId,
            provider: "gexzh",
            provider_user_id: canonicalProviderUserId,
            encrypted_access_token: encryptedAccessToken,
            encrypted_refresh_token: encryptedRefreshToken,
            expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,provider" }
        );

      if (linkError) {
        throw new Error("Unable to link Gexzh account.");
      }
    }

    // 建立本站会话 Cookie（pendingCookies 将直接写入返回的 Redirect 响应）
    const { data: linkData, error: linkGenError } =
      await supabaseAdmin.auth.admin.generateLink({
        type: "magiclink",
        email: targetEmail,
      });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkGenError || !tokenHash) {
      throw new Error("Unable to establish session link.");
    }

    const { error: verifyOtpError } = await supabaseAuth.auth.verifyOtp({
      token_hash: tokenHash,
      type: "magiclink",
    });

    if (verifyOtpError) {
      throw new Error("Unable to verify session token.");
    }

    const finalTarget = isNewUser ? "/profile?gexzh=welcome" : returnTo;
    return buildRedirectWithCookies(request, finalTarget, pendingCookies);
  } catch (error) {
    console.error(
      "Gexzh OAuth callback error:",
      error instanceof Error ? error.message : "unknown error"
    );
    return buildRedirectWithCookies(
      request,
      appendQueryParam(fallbackBase, "gexzh", "oauth_error"),
      pendingCookies
    );
  }
}
