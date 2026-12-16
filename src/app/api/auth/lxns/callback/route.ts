import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/crypto";
import { LXNS_API_BASE, LXNS_TOKEN_ENDPOINT } from "@/lib/lxns/client";
import { buildPublicUrl, getPublicOrigin } from "@/lib/request-origin";
import type {
  LxnsApiEnvelope,
  LxnsChunithmPlayer,
  LxnsMaimaiPlayer,
  LxnsUserProfile,
} from "@/lib/lxns/types";

const COOKIE_NAME = "lxns_oauth_transaction";

interface OAuthTransaction {
  userId: string;
  state: string;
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
  return new URL("/api/auth/lxns/callback", getPublicOrigin(request)).toString();
}

function redirectToProfile(request: NextRequest, result: string) {
  const response = NextResponse.redirect(
    buildPublicUrl(request, `/profile?lxns=${result}`)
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

function unwrapLxnsJson<T>(raw: LxnsApiEnvelope<T> | T): T | null {
  if (raw && typeof raw === "object") {
    const env = raw as LxnsApiEnvelope<T>;
    if (env.success === false) {
      return null;
    }
    if ("data" in env && env.data !== undefined) {
      return env.data as T;
    }
  }
  return raw as T;
}

async function resolveLxnsProviderUserId(accessToken: string): Promise<string> {
  const headers = {
    Authorization: `Bearer ${accessToken}`,
    Accept: "application/json",
  };

  // 1. 优先读取落雪用户资料
  try {
    const profileRes = await fetch(`${LXNS_API_BASE}/user/profile`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (profileRes.ok) {
      const raw = (await profileRes.json()) as
        | LxnsApiEnvelope<LxnsUserProfile>
        | LxnsUserProfile;
      const profile = unwrapLxnsJson(raw);
      const id = profile?.id ?? profile?.qq ?? profile?.name;
      if (id !== undefined && id !== null && String(id).trim()) {
        return String(id).trim();
      }
    }
  } catch {
    // Fall back to player endpoints.
  }

  // 2. 回退读取 maimai DX 玩家好友码
  try {
    const maiRes = await fetch(`${LXNS_API_BASE}/user/maimai/player`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (maiRes.ok) {
      const raw = (await maiRes.json()) as
        | LxnsApiEnvelope<LxnsMaimaiPlayer>
        | LxnsMaimaiPlayer;
      const player = unwrapLxnsJson(raw);
      if (player?.friend_code) {
        return `maimai:${player.friend_code}`;
      }
    }
  } catch {
    // Fall back to chunithm player endpoint.
  }

  // 3. 回退读取 CHUNITHM 玩家好友码
  try {
    const chuRes = await fetch(`${LXNS_API_BASE}/user/chunithm/player`, {
      headers,
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (chuRes.ok) {
      const raw = (await chuRes.json()) as
        | LxnsApiEnvelope<LxnsChunithmPlayer>
        | LxnsChunithmPlayer;
      const player = unwrapLxnsJson(raw);
      if (player?.friend_code) {
        return `chunithm:${player.friend_code}`;
      }
    }
  } catch {
    // Ignore and throw below.
  }

  throw new Error("Unable to resolve LXNS user identity from API.");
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

    const tokenBody = new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      grant_type: "authorization_code",
      code,
      redirect_uri: redirectUri,
    });

    const tokenResponse = await fetch(LXNS_TOKEN_ENDPOINT, {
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

    const tokens = unwrapLxnsJson(rawTokenJson);
    if (!tokens?.access_token) {
      throw new Error("Invalid LXNS token response: missing access_token.");
    }

    const providerUserId = await resolveLxnsProviderUserId(tokens.access_token);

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
