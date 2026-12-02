
import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { encryptToken } from "@/lib/crypto";

const AUTH_ISSUER = "https://auth.diving-fish.com";

const REDIRECT_URI =
  process.env.WATERFISH_REDIRECT_URI ||
  "https://cgs-music-game-ranking.netlify.app/api/auth/waterfish/callback";

const COOKIE_NAME = "waterfish_oauth_transaction";

const SCOPES = [
  "openid",
  "profile",
  "prober.profile.read",
  "prober.records.read",
  "chunithm.records.read",
].join(" ");

export async function GET(request: NextRequest) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.redirect(new URL("/login", request.url));
    }

    const clientId = process.env.WATERFISH_CLIENT_ID;

    if (!clientId) {
      throw new Error("Waterfish OAuth client ID is missing.");
    }

    const verifier = randomBytes(48).toString("base64url");

    const challenge = createHash("sha256")
      .update(verifier)
      .digest("base64url");

    const state = randomBytes(32).toString("base64url");

    const transaction = {
      userId: user.id,
      state,
      verifier,
      createdAt: Date.now(),
    };

    const discoveryResponse = await fetch(
      `${AUTH_ISSUER}/.well-known/openid-configuration`,
      { cache: "no-store" }
    );

    if (!discoveryResponse.ok) {
      throw new Error("Unable to load Waterfish OAuth configuration.");
    }

    const discovery = await discoveryResponse.json();

    if (
      typeof discovery.authorization_endpoint !== "string" ||
      !discovery.authorization_endpoint.startsWith(`${AUTH_ISSUER}/`)
    ) {
      throw new Error("Invalid Waterfish authorization endpoint.");
    }

    const authorizationUrl = new URL(
      discovery.authorization_endpoint
    );

    authorizationUrl.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: REDIRECT_URI,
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
  } catch {
    return NextResponse.redirect(
      new URL("/profile?waterfish=oauth_error", request.url)
    );
  }
}
