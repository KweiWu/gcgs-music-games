import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { LXNS_API_BASE, LXNS_TOKEN_ENDPOINT } from "@/lib/lxns/client";
import type { LxnsApiEnvelope, LxnsUserProfile } from "@/lib/lxns/types";

const COOKIE_NAME = "lxns_oauth_transaction";

interface OAuthTransaction {
  userId: string;
  state: string;
  verifier: string;
  redirectUri?: string;
  createdAt: number;
}

interface TokenPayload {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

function resolveRedirectUri(
  request: NextRequest,
  transaction?: OAuthTransaction
): string {
  if (transaction?.redirectUri) return transaction.redirectUri;
  const configured = process.env.LXNS_REDIRECT_URI?.trim();
  if (configured) return configured;
  return new URL("/api/auth/lxns/callback", request.nextUrl.origin).toString();
}

function redirectToProfile(request: NextRequest, result: string) {
  const response = NextResponse.redirect(
    new URL(`/profile?lxns=${result}`, request.url)
  );

  response.cookies.set(COOKIE_NAME, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/api/auth/lxns",
    maxAge: 0,
  });

  return response;
}

function safeCompare(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);

  return left.length === right.length && timingSafeEqual(left, right);
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const cookie = request.cookies.get(COOKIE_NAME)?.value;

    if (!cookie) {
      console.error("LXNS OAuth callback failed: transaction cookie missing.");
      return redirectToProfile(request, "oauth_error");
    }

    const transaction = JSON.parse(decryptToken(cookie)) as OAuthTransaction;

    if (
      !transaction.userId ||
      !transaction.state ||
      !transaction.verifier ||
      !transaction.createdAt ||
      !Number.isFinite(transaction.createdAt) ||
      Date.now() - transaction.createdAt > 10 * 60 * 1000 ||
      transaction.createdAt > Date.now() + 30 * 1000
    ) {
      console.error("LXNS OAuth callback failed: invalid or expired transaction.");
      return redirectToProfile(request, "oauth_error");
    }

    const returnedState = request.nextUrl.searchParams.get("state");

    if (!returnedState || !safeCompare(returnedState, transaction.state)) {
      console.error("LXNS OAuth callback failed: state mismatch.");
      return redirectToProfile(request, "oauth_error");
    }

    const supabaseAuth = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabaseAuth.auth.getUser();

    if (authError || !user || user.id !== transaction.userId) {
      return redirectToProfile(request, "session_mismatch");
    }

    if (request.nextUrl.searchParams.has("error")) {
      return redirectToProfile(request, "denied");
    }

    const code = request.nextUrl.searchParams.get("code");
    if (!code) {
      return redirectToProfile(request, "oauth_error");
    }

    const clientId = process.env.LXNS_CLIENT_ID?.trim();
    const clientSecret = process.env.LXNS_CLIENT_SECRET?.trim();

    if (!clientId || !clientSecret) {
      console.error("LXNS OAuth callback failed: client credentials missing.");
      return redirectToProfile(request, "missing_config");
    }

    const redirectUri = resolveRedirectUri(request, transaction);

    const tokenResponse = await fetch(LXNS_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "authorization_code",
        code,
        redirect_uri: redirectUri,
        code_verifier: transaction.verifier,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if (!tokenResponse.ok) {
      const errorText = await tokenResponse.text().catch(() => "");
      throw new Error(
        `LXNS token exchange failed (HTTP ${tokenResponse.status}): ${errorText.slice(0, 200)}`
      );
    }

    const rawTokenJson = (await tokenResponse.json()) as
      | LxnsApiEnvelope<TokenPayload>
      | TokenPayload;
    if (
      rawTokenJson &&
      typeof rawTokenJson === "object" &&
      "success" in rawTokenJson &&
      rawTokenJson.success === false
    ) {
      throw new Error(
        `LXNS token exchange rejected: ${rawTokenJson.message || "unknown error"}`
      );
    }
    const tokens =
      rawTokenJson &&
      typeof rawTokenJson === "object" &&
      "data" in rawTokenJson &&
      rawTokenJson.data
        ? rawTokenJson.data
        : (rawTokenJson as TokenPayload);

    if (!tokens?.access_token) {
      throw new Error("Invalid LXNS token response: missing access_token.");
    }

    const profileResponse = await fetch(`${LXNS_API_BASE}/user/profile`, {
      headers: {
        Authorization: `Bearer ${tokens.access_token}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });

    if (!profileResponse.ok) {
      throw new Error(
        `Unable to retrieve LXNS user profile (HTTP ${profileResponse.status}).`
      );
    }

    const rawProfile = (await profileResponse.json()) as
      | LxnsApiEnvelope<LxnsUserProfile>
      | LxnsUserProfile;
    if (
      rawProfile &&
      typeof rawProfile === "object" &&
      "success" in rawProfile &&
      rawProfile.success === false
    ) {
      throw new Error(
        `LXNS profile request rejected: ${rawProfile.message || "unknown error"}`
      );
    }
    const profile =
      rawProfile &&
      typeof rawProfile === "object" &&
      "data" in rawProfile &&
      rawProfile.data
        ? rawProfile.data
        : (rawProfile as LxnsUserProfile);

    const resolvedId = profile?.id ?? profile?.name ?? profile?.qq;
    if (resolvedId === undefined || resolvedId === null || !String(resolvedId).trim()) {
      throw new Error("LXNS user ID is missing from profile response.");
    }
    const providerUserId = String(resolvedId).trim();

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
        .eq("provider", "lxns")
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
          provider: "lxns",
          provider_user_id: providerUserId,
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
      throw new Error(`Unable to save LXNS connection: ${saveError.message}`);
    }

    return redirectToProfile(request, "connected");
  } catch (error) {
    console.error("LXNS OAuth callback error:", error);
    return redirectToProfile(request, "oauth_error");
  }
}
