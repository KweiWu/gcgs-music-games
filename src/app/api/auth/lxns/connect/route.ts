import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { encryptToken } from "@/lib/crypto";
import { LXNS_BASE_URL } from "@/lib/lxns/client";

const COOKIE_NAME = "lxns_oauth_transaction";

const SCOPES = ["read_user_profile", "read_player"].join(" ");

function resolveRedirectUri(request: NextRequest): string {
  const configured = process.env.LXNS_REDIRECT_URI?.trim();
  if (configured) return configured;
  return new URL("/api/auth/lxns/callback", request.nextUrl.origin).toString();
}

export async function GET(request: NextRequest) {
  await connection();
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    const clientId = process.env.LXNS_CLIENT_ID?.trim();

    if (!clientId) {
      console.error("LXNS OAuth connect failed: LXNS_CLIENT_ID is missing.");
      return NextResponse.redirect(
        new URL("/profile?lxns=missing_config", request.url)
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

    const authorizationUrl = new URL(`${LXNS_BASE_URL}/oauth/authorize`);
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
        path: "/api/auth/lxns",
        maxAge: 600,
      }
    );

    return response;
  } catch (error) {
    console.error("LXNS OAuth connect error:", error);
    return NextResponse.redirect(
      new URL("/profile?lxns=oauth_error", request.url)
    );
  }
}
