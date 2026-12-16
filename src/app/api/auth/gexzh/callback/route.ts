import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/crypto";
import {
  GEXZH_ISSUER,
  exchangeGexzhCode,
  fetchGexzhDiscovery,
  fetchGexzhUserInfo,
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

function resolveRedirectUri(
  request: NextRequest,
  transaction?: GexzhOAuthTransaction
): string {
  if (transaction?.redirectUri) return transaction.redirectUri;
  const configured = process.env.GEXZH_REDIRECT_URI?.trim();
  if (configured) return configured;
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

function appendQueryParam(relativePath: string, key: string, value: string): string {
  const url = new URL(relativePath, "https://local.invalid");
  url.searchParams.set(key, value);
  return `${url.pathname}${url.search}${url.hash}`;
}

function buildClearedRedirect(request: NextRequest, relativeTarget: string) {
  const safePath = sanitizeReturnTo(relativeTarget, "/login");
  const response = NextResponse.redirect(buildPublicUrl(request, safePath));

  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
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

  let fallbackBase = "/login";

  try {
    const cookie = request.cookies.get(COOKIE_NAME)?.value;
    if (!cookie) {
      console.error("Gexzh OAuth callback failed: transaction cookie missing.");
      return buildClearedRedirect(request, "/login?gexzh=oauth_error");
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
      console.error("Gexzh OAuth callback failed: invalid or expired transaction.");
      return buildClearedRedirect(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error")
      );
    }

    // 检查 state
    const returnedState = request.nextUrl.searchParams.get("state");
    if (!returnedState || !safeCompare(returnedState, transaction.state)) {
      console.error("Gexzh OAuth callback failed: state mismatch.");
      return buildClearedRedirect(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error")
      );
    }

    // 检查发行方 iss（若回调携带 iss 参数，必须严格等于 https://gexzh.com）
    const returnedIss = request.nextUrl.searchParams.get("iss");
    if (returnedIss && returnedIss !== GEXZH_ISSUER) {
      console.error("Gexzh OAuth callback failed: issuer mismatch.");
      return buildClearedRedirect(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error")
      );
    }

    // 用户取消授权时清理本次尝试并恢复原页面
    if (request.nextUrl.searchParams.has("error")) {
      const cancelTarget = mode === "bind" ? "/profile" : returnTo === "/" ? "/login" : returnTo;
      return buildClearedRedirect(
        request,
        appendQueryParam(cancelTarget, "gexzh", "denied")
      );
    }

    const code = request.nextUrl.searchParams.get("code");
    if (!code) {
      return buildClearedRedirect(
        request,
        appendQueryParam(fallbackBase, "gexzh", "oauth_error")
      );
    }

    const clientId = process.env.GEXZH_CLIENT_ID?.trim();
    const clientSecret = process.env.GEXZH_CLIENT_SECRET?.trim();
    if (!clientId || !clientSecret) {
      console.error("Gexzh OAuth callback failed: client credentials missing.");
      return buildClearedRedirect(
        request,
        appendQueryParam(fallbackBase, "gexzh", "missing_config")
      );
    }

    const supabaseAuth = await createClient();

    // 绑定模式必须确认当前会话仍是发起绑定的同一个校园账号
    if (mode === "bind") {
      const {
        data: { user },
        error: authError,
      } = await supabaseAuth.auth.getUser();

      if (authError || !user || !transaction.userId || user.id !== transaction.userId) {
        return buildClearedRedirect(request, "/profile?gexzh=session_mismatch");
      }
    }

    const discovery = await fetchGexzhDiscovery();
    const redirectUri = resolveRedirectUri(request, transaction);

    const tokens = await exchangeGexzhCode({
      tokenEndpoint: discovery.token_endpoint,
      clientId,
      clientSecret,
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
      expectedClientId: clientId,
      expectedNonce: transaction.nonce,
    });

    const gexzhSub = claims.sub.trim();
    let displayNickname =
      claims.nickname || claims.name || claims.preferred_username;

    // 仅在包含 profile 权限且存在 access_token 与 userinfo 端点时按需读取昵称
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

    // 查询该鸽小站 sub 是否已绑定过本站账号
    const { data: existingBySub, error: lookupError } = await supabaseAdmin
      .from("provider_connections")
      .select("user_id")
      .eq("provider", "gexzh")
      .eq("provider_user_id", gexzhSub)
      .maybeSingle();

    if (lookupError) {
      throw new Error(`Unable to query Gexzh binding: ${lookupError.message}`);
    }

    // ============ 分支 1：老用户绑定模式 ============
    if (mode === "bind") {
      const currentUserId = transaction.userId as string;

      if (existingBySub && existingBySub.user_id !== currentUserId) {
        return buildClearedRedirect(request, "/profile?gexzh=already_bound");
      }

      const { error: bindError } = await supabaseAdmin
        .from("provider_connections")
        .upsert(
          {
            user_id: currentUserId,
            provider: "gexzh",
            provider_user_id: gexzhSub,
            encrypted_access_token: encryptedAccessToken,
            encrypted_refresh_token: encryptedRefreshToken,
            expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,provider" }
        );

      if (bindError) {
        throw new Error(`Unable to save Gexzh binding: ${bindError.message}`);
      }

      // 绑定鸽小站即免学籍认证
      const { error: verifyError } = await supabaseAdmin
        .from("profiles")
        .update({ student_verification_status: "verified" })
        .eq("user_id", currentUserId);

      if (verifyError) {
        console.error(
          "Failed to auto-verify profile after Gexzh bind:",
          verifyError
        );
      }

      return buildClearedRedirect(request, "/profile?gexzh=connected");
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

      // 刷新凭据与学籍认证状态
      await supabaseAdmin
        .from("provider_connections")
        .update({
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
        throw new Error(
          `Unable to create user for Gexzh login: ${createError?.message || "unknown error"}`
        );
      }

      targetUserId = created.user.id;

      // 确保 profiles 为 verified（免学籍认证）
      const { error: verifyError } = await supabaseAdmin
        .from("profiles")
        .update({ student_verification_status: "verified" })
        .eq("user_id", targetUserId);

      if (verifyError) {
        console.error(
          "Failed to auto-verify new Gexzh user profile:",
          verifyError
        );
      }

      const { error: linkError } = await supabaseAdmin
        .from("provider_connections")
        .upsert(
          {
            user_id: targetUserId,
            provider: "gexzh",
            provider_user_id: gexzhSub,
            encrypted_access_token: encryptedAccessToken,
            encrypted_refresh_token: encryptedRefreshToken,
            expires_at: expiresAt,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "user_id,provider" }
        );

      if (linkError) {
        throw new Error(`Unable to link Gexzh account: ${linkError.message}`);
      }
    }

    // 为该用户生成一次性 magiclink token 并直接在服务端建立 Supabase 会话 Cookie
    const { data: linkData, error: linkGenError } =
      await supabaseAdmin.auth.admin.generateLink({
        type: "magiclink",
        email: targetEmail,
      });

    const tokenHash = linkData?.properties?.hashed_token;
    if (linkGenError || !tokenHash) {
      throw new Error(
        `Unable to establish session: ${linkGenError?.message || "missing token_hash"}`
      );
    }

    const { error: verifyOtpError } = await supabaseAuth.auth.verifyOtp({
      token_hash: tokenHash,
      type: "magiclink",
    });

    if (verifyOtpError) {
      throw new Error(`Unable to verify session token: ${verifyOtpError.message}`);
    }

    const finalTarget = isNewUser ? "/profile?gexzh=welcome" : returnTo;
    return buildClearedRedirect(request, finalTarget);
  } catch (error) {
    console.error("Gexzh OAuth callback error:", error);
    return buildClearedRedirect(
      request,
      appendQueryParam(fallbackBase, "gexzh", "oauth_error")
    );
  }
}
