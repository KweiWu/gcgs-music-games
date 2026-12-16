import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { buildPublicUrl, getPublicOrigin } from "@/lib/request-origin";

const AUTH_ISSUER = "https://auth.diving-fish.com";
const COOKIE_NAME = "waterfish_oauth_transaction";

interface OAuthTransaction {
  userId: string;
  state: string;
  verifier: string;
  redirectUri?: string;
  createdAt: number;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

interface UserInfoResponse {
  sub?: string;
  preferred_username?: string;
  username?: string;
  id?: string | number;
}

function resolveRedirectUri(
  request: NextRequest,
  transaction?: OAuthTransaction
): string {
  if (transaction?.redirectUri) return transaction.redirectUri;
  const configured = process.env.WATERFISH_REDIRECT_URI?.trim();
  if (configured) return configured;
  return new URL(
    "/api/auth/waterfish/callback",
    getPublicOrigin(request)
  ).toString();
}

function redirectToProfile(request: NextRequest, result: string) {
  const response = NextResponse.redirect(
    buildPublicUrl(request, `/profile?waterfish=${result}`)
  );

  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/waterfish",
    maxAge: 0,
  });

  return response;
}

function safeCompare(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return (
    left.length === right.length &&
    timingSafeEqual(left, right)
  );
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const cookie = request.cookies.get(COOKIE_NAME)?.value;

    if (!cookie) {
      console.error("Waterfish OAuth callback failed: transaction cookie missing.");
      return redirectToProfile(request, "oauth_error");
    }

    const transaction = JSON.parse(
      decryptToken(cookie)
    ) as OAuthTransaction;

    if (
      !transaction.userId ||
      !transaction.state ||
      !transaction.verifier ||
      !transaction.createdAt ||
      !Number.isFinite(transaction.createdAt) ||
      Date.now() - transaction.createdAt > 10 * 60 * 1000 ||
      transaction.createdAt > Date.now() + 30 * 1000
    ) {
      console.error("Waterfish OAuth callback failed: invalid or expired transaction.");
      return redirectToProfile(request, "oauth_error");
    }

    const returnedState = request.nextUrl.searchParams.get("state");

    if (
      !returnedState ||
      !safeCompare(returnedState, transaction.state)
    ) {
      console.error("Waterfish OAuth callback failed: state mismatch.");
      return redirectToProfile(request, "oauth_error");
    }

    // 确认回调时仍然是发起授权的同一个校园账号
    const supabaseAuth = await createClient();

    const {
      data: { user },
      error: authError,
    } = await supabaseAuth.auth.getUser();

    if (
      authError ||
      !user ||
      user.id !== transaction.userId
    ) {
      return redirectToProfile(request, "session_mismatch");
    }

    if (request.nextUrl.searchParams.has("error")) {
      return redirectToProfile(request, "denied");
    }

    const code = request.nextUrl.searchParams.get("code");

    if (!code) {
      return redirectToProfile(request, "oauth_error");
    }

    const clientId = process.env.WATERFISH_CLIENT_ID?.trim();
    const clientSecret = process.env.WATERFISH_CLIENT_SECRET?.trim();

    if (!clientId || !clientSecret) {
      console.error("Waterfish OAuth callback failed: client credentials missing.");
      return redirectToProfile(request, "missing_config");
    }

    const discoveryResponse = await fetch(
      `${AUTH_ISSUER}/.well-known/openid-configuration`,
      { cache: "no-store", signal: AbortSignal.timeout(12_000) }
    );

    if (!discoveryResponse.ok) {
      throw new Error(
        `Unable to load OAuth configuration (HTTP ${discoveryResponse.status}).`
      );
    }

    const discovery = await discoveryResponse.json();

    if (
      typeof discovery.token_endpoint !== "string" ||
      typeof discovery.userinfo_endpoint !== "string"
    ) {
      throw new Error("Invalid OAuth discovery response.");
    }

    const tokenEndpoint = new URL(discovery.token_endpoint);
    const userinfoEndpoint = new URL(discovery.userinfo_endpoint);

    if (
      tokenEndpoint.origin !== AUTH_ISSUER ||
      userinfoEndpoint.origin !== AUTH_ISSUER
    ) {
      throw new Error("Invalid OAuth endpoint.");
    }

    const redirectUri = resolveRedirectUri(request, transaction);

    const tokenBody = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret,
      code_verifier: transaction.verifier,
    });

    const tokenResponse = await fetch(tokenEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: tokenBody,
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text().catch(() => "");
      throw new Error(
        `Waterfish token exchange failed (HTTP ${tokenResponse.status}): ${errorText.slice(0, 200)}`
      );
    }

    const tokens = (await tokenResponse.json()) as TokenResponse;

    if (!tokens.access_token) {
      throw new Error("Invalid Waterfish token response: missing access_token.");
    }

    const userinfoResponse = await fetch(userinfoEndpoint, {
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if (!userinfoResponse.ok) {
      throw new Error(
        `Unable to retrieve Waterfish user information (HTTP ${userinfoResponse.status}).`
      );
    }

    const userInfo = (await userinfoResponse.json()) as UserInfoResponse;
    const providerUserId =
      userInfo.sub ||
      userInfo.preferred_username ||
      userInfo.username ||
      (userInfo.id !== undefined ? String(userInfo.id) : undefined);

    if (!providerUserId) {
      throw new Error("Waterfish user ID is missing.");
    }

    const expiresAt =
      typeof tokens.expires_in === "number" &&
      Number.isFinite(tokens.expires_in) &&
      tokens.expires_in > 0
        ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
        : null;

    const supabaseAdmin = createAdminClient();

    let encryptedRefreshToken: string | null = tokens.refresh_token
      ? encryptToken(tokens.refresh_token)
      : null;

    if (!encryptedRefreshToken) {
      const { data: existingConnection } = await supabaseAdmin
        .from("provider_connections")
        .select("encrypted_refresh_token")
        .eq("user_id", transaction.userId)
        .eq("provider", "waterfish")
        .maybeSingle();

      if (existingConnection?.encrypted_refresh_token) {
        encryptedRefreshToken = existingConnection.encrypted_refresh_token;
      }
    }

    const { error: saveError } = await supabaseAdmin
      .from("provider_connections")
      .upsert(
        {
          user_id: transaction.userId,
          provider: "waterfish",
          provider_user_id: String(providerUserId),
          encrypted_access_token: encryptToken(tokens.access_token),
          encrypted_refresh_token: encryptedRefreshToken,
          expires_at: expiresAt,
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id,provider",
        }
      );

    if (saveError) {
      throw new Error(`Unable to save Waterfish connection: ${saveError.message}`);
    }

    return redirectToProfile(request, "connected");
  } catch (error) {
    console.error("Waterfish OAuth callback error:", error);
    return redirectToProfile(request, "oauth_error");
  }
}
