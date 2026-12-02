
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/crypto";

const AUTH_ISSUER = "https://auth.diving-fish.com";

const REDIRECT_URI =
  process.env.WATERFISH_REDIRECT_URI ||
  "https://cgs-music-game-ranking.netlify.app/api/auth/waterfish/callback";

const COOKIE_NAME = "waterfish_oauth_transaction";

interface OAuthTransaction {
  userId: string;
  state: string;
  verifier: string;
  createdAt: number;
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

interface UserInfoResponse {
  sub?: string;
}

function redirectToProfile(
  request: NextRequest,
  result: string
) {
  const response = NextResponse.redirect(
    new URL(`/profile?waterfish=${result}`, request.url)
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
  try {
    const cookie = request.cookies.get(COOKIE_NAME)?.value;

    if (!cookie) {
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
      return redirectToProfile(request, "oauth_error");
    }

    const returnedState = request.nextUrl.searchParams.get("state");

    if (
      !returnedState ||
      !safeCompare(returnedState, transaction.state)
    ) {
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

    const clientId = process.env.WATERFISH_CLIENT_ID;
    const clientSecret = process.env.WATERFISH_CLIENT_SECRET;

    if (!clientId || !clientSecret) {
      throw new Error("Waterfish OAuth configuration is missing.");
    }

    const discoveryResponse = await fetch(
      `${AUTH_ISSUER}/.well-known/openid-configuration`,
      { cache: "no-store" }
    );

    if (!discoveryResponse.ok) {
      throw new Error("Unable to load OAuth configuration.");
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

    const tokenBody = new URLSearchParams({
      grant_type: "authorization_code",
      code,
      redirect_uri: REDIRECT_URI,
      client_id: clientId,
      client_secret: clientSecret,
      code_verifier: transaction.verifier,
    });

    const tokenResponse = await fetch(tokenEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: tokenBody,
      cache: "no-store",
    });

    if (!tokenResponse.ok) {
      throw new Error("Waterfish token exchange failed.");
    }

    const tokens = (await tokenResponse.json()) as TokenResponse;

    if (
      !tokens.access_token ||
      !tokens.refresh_token ||
      typeof tokens.expires_in !== "number" ||
      !Number.isFinite(tokens.expires_in) ||
      tokens.expires_in <= 0
    ) {
      throw new Error("Invalid Waterfish token response.");
    }

    const userinfoResponse = await fetch(userinfoEndpoint, {
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
      },
      cache: "no-store",
    });

    if (!userinfoResponse.ok) {
      throw new Error("Unable to retrieve Waterfish user information.");
    }

    const userInfo =
      (await userinfoResponse.json()) as UserInfoResponse;

    if (!userInfo.sub) {
      throw new Error("Waterfish user ID is missing.");
    }

    const supabaseAdmin = createAdminClient();

    const { error: saveError } = await supabaseAdmin
      .from("provider_connections")
      .upsert(
        {
          user_id: transaction.userId,
          provider: "waterfish",
          provider_user_id: userInfo.sub,
          encrypted_access_token: encryptToken(tokens.access_token),
          encrypted_refresh_token: encryptToken(tokens.refresh_token),
          expires_at: new Date(
            Date.now() + tokens.expires_in * 1000
          ).toISOString(),
          updated_at: new Date().toISOString(),
        },
        {
          onConflict: "user_id,provider",
        }
      );

    if (saveError) {
      throw new Error("Unable to save Waterfish connection.");
    }

    return redirectToProfile(request, "connected");
  } catch {
    return redirectToProfile(request, "oauth_error");
  }
}
