import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { encryptToken } from "@/lib/crypto";
import { buildPublicUrl, getPublicOrigin } from "@/lib/request-origin";

const AUTH_ISSUER = "https://auth.diving-fish.com";
const COOKIE_NAME = "waterfish_oauth_transaction";

const SCOPES = [
  "openid",
  "profile",
  "prober.profile.read",
  "prober.records.read",
  "chunithm.records.read",
].join(" ");

function resolveRedirectUri(request: NextRequest): string {
  const configured = process.env.WATERFISH_REDIRECT_URI?.trim();
  if (configured) return configured;
  return new URL(
    "/api/auth/waterfish/callback",
    getPublicOrigin(request)
  ).toString();
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.redirect(buildPublicUrl(request, "/login"));
    }

    const clientId = process.env.WATERFISH_CLIENT_ID?.trim();

    if (!clientId) {
      console.error("Waterfish OAuth connect failed: WATERFISH_CLIENT_ID is missing.");
      return NextResponse.redirect(
        buildPublicUrl(request, "/profile?waterfish=missing_config")
      );
    }

    const redirectUri = resolveRedirectUri(request);
    const verifier = randomBytes(48).toString("base64url");

    const challenge = createHash("sha256")
      .update(verifier)
      .digest("base64url");

    const state = randomBytes(32).toString("base64url");

    const transaction = {
      userId: user.id,
      state,
      verifier,
      redirectUri,
      createdAt: Date.now(),
    };

    const discoveryResponse = await fetch(
      `${AUTH_ISSUER}/.well-known/openid-configuration`,
      { cache: "no-store", signal: AbortSignal.timeout(12_000) }
    );

    if (!discoveryResponse.ok) {
      throw new Error(
        `Unable to load Waterfish OAuth configuration (HTTP ${discoveryResponse.status}).`
      );
    }

    const discovery = await discoveryResponse.json();

    if (
      typeof discovery.authorization_endpoint !== "string" ||
      !discovery.authorization_endpoint.startsWith(`${AUTH_ISSUER}/`)
    ) {
      throw new Error("Invalid Waterfish authorization endpoint.");
    }

    const authorizationUrl = new URL(discovery.authorization_endpoint);

    authorizationUrl.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope: SCOPES,
      state,
      code_challenge: challenge,
      code_challenge_method: "S256",
    }).toString();

    const response = NextResponse.redirect(authorizationUrl);

    response.cookies.set(
      COOKIE_NAME,
      encryptToken(JSON.stringify(transaction)),
      {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/api/auth/waterfish",
        maxAge: 600,
      }
    );

    return response;
  } catch (error) {
    console.error("Waterfish OAuth connect error:", error);
    return NextResponse.redirect(
      buildPublicUrl(request, "/profile?waterfish=oauth_error")
    );
  }
}
