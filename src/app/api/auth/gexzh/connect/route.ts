import { createHash, randomBytes } from "node:crypto";
import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { encryptToken } from "@/lib/crypto";
import { fetchGexzhDiscovery, sanitizeReturnTo } from "@/lib/gexzh/oidc";
import { buildPublicUrl, getPublicOrigin } from "@/lib/request-origin";

const COOKIE_NAME = "gexzh_oauth_transaction";

type GexzhMode = "login" | "bind";

function resolveRedirectUri(request: NextRequest): string {
  const configured = process.env.GEXZH_REDIRECT_URI?.trim();
  if (configured) return configured;
  return new URL(
    "/api/auth/gexzh/callback",
    getPublicOrigin(request)
  ).toString();
}

function resolveScopes(): string {
  const configured = process.env.GEXZH_SCOPES?.trim();
  return configured || "openid";
}

function redirectWithError(
  request: NextRequest,
  mode: GexzhMode,
  code: string
) {
  const target =
    mode === "bind" ? `/profile?gexzh=${code}` : `/login?gexzh=${code}`;
  return NextResponse.redirect(buildPublicUrl(request, target));
}

export async function GET(request: NextRequest) {
  await connection();

  const rawMode = request.nextUrl.searchParams.get("mode");
  const mode: GexzhMode = rawMode === "bind" ? "bind" : "login";

  try {
    let userId: string | null = null;

    if (mode === "bind") {
      const supabase = await createClient();
      const {
        data: { user },
      } = await supabase.auth.getUser();

      if (!user) {
        return NextResponse.redirect(buildPublicUrl(request, "/login"));
      }
      userId = user.id;
    }

    const clientId = process.env.GEXZH_CLIENT_ID?.trim();
    if (!clientId) {
      console.error("Gexzh OAuth connect failed: GEXZH_CLIENT_ID is missing.");
      return redirectWithError(request, mode, "missing_config");
    }

    const redirectUri = resolveRedirectUri(request);
    const scope = resolveScopes();
    const defaultReturnTo = mode === "bind" ? "/profile" : "/";
    const returnTo = sanitizeReturnTo(
      request.nextUrl.searchParams.get("returnTo"),
      defaultReturnTo
    );

    const state = randomBytes(32).toString("base64url");
    const nonce = randomBytes(32).toString("base64url");
    const verifier = randomBytes(48).toString("base64url");
    const challenge = createHash("sha256").update(verifier).digest("base64url");

    const discovery = await fetchGexzhDiscovery();

    const transaction = {
      mode,
      userId,
      state,
      nonce,
      verifier,
      scope,
      redirectUri,
      returnTo,
      createdAt: Date.now(),
    };

    const authorizationUrl = new URL(discovery.authorization_endpoint);
    authorizationUrl.search = new URLSearchParams({
      response_type: "code",
      client_id: clientId,
      redirect_uri: redirectUri,
      scope,
      state,
      nonce,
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
        path: "/api/auth/gexzh",
        maxAge: 600,
      }
    );

    return response;
  } catch (error) {
    console.error("Gexzh OAuth connect error:", error);
    return redirectWithError(request, mode, "oauth_error");
  }
}
