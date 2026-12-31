import "server-only";

import {
  createPublicKey,
  verify,
  type JsonWebKey as CryptoJsonWebKey,
} from "node:crypto";

export const GEXZH_ISSUER = "https://gexzh.com";
export const GEXZH_DISCOVERY_URL = `${GEXZH_ISSUER}/.well-known/openid-configuration`;

export interface GexzhDiscoveryDocument {
  issuer: string;
  authorization_endpoint: string;
  token_endpoint: string;
  jwks_uri: string;
  userinfo_endpoint?: string;
  authorization_response_iss_parameter_supported?: boolean;
}

export interface GexzhTokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  id_token?: string;
  refresh_token?: string;
  scope?: string;
}

export interface GexzhIdTokenClaims {
  iss: string;
  sub: string;
  aud: string | string[];
  azp?: string;
  exp: number;
  iat: number;
  nonce?: string;
  nickname?: string;
  name?: string;
  preferred_username?: string;
}

interface JwkKey {
  kty?: string;
  crv?: string;
  kid?: string;
  use?: string;
  alg?: string;
  x?: string;
  y?: string;
}

interface JwksResponse {
  keys?: JwkKey[];
}

/** 去除环境变量可能误带的成对首尾引号与空白 */
export function cleanEnvValue(raw: string | undefined): string {
  if (!raw) return "";
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/** 读取并校验 GEXZH 服务端配置；未填写真实密钥时视为未就绪 */
export function getGexzhEnvConfig() {
  const configuredIssuer = cleanEnvValue(process.env.GEXZH_ISSUER);
  if (configuredIssuer && configuredIssuer !== GEXZH_ISSUER) {
    throw new Error(
      `Invalid GEXZH_ISSUER configuration: expected ${GEXZH_ISSUER}.`
    );
  }

  const clientId = cleanEnvValue(process.env.GEXZH_CLIENT_ID);
  const rawSecret = cleanEnvValue(process.env.GEXZH_CLIENT_SECRET);
  const clientSecret =
    !rawSecret ||
    rawSecret.startsWith("<") ||
    rawSecret.includes("仅在服务端环境中填写")
      ? ""
      : rawSecret;

  const redirectUri = cleanEnvValue(process.env.GEXZH_REDIRECT_URI);
  const scope =
    cleanEnvValue(process.env.GEXZH_SCOPE) ||
    cleanEnvValue(process.env.GEXZH_SCOPES) ||
    "openid profile";

  return {
    issuer: GEXZH_ISSUER,
    clientId,
    clientSecret,
    redirectUri,
    scope,
  };
}

/** 短期防重放缓存：拒绝重复使用的 OAuth state */
const consumedStates = new Map<string, number>();
const STATE_TTL_MS = 15 * 60 * 1000;

export function consumeOAuthStateOnce(state: string): boolean {
  const now = Date.now();
  for (const [key, expiresAt] of consumedStates.entries()) {
    if (expiresAt <= now) {
      consumedStates.delete(key);
    }
  }
  if (consumedStates.has(state)) {
    return false;
  }
  consumedStates.set(state, now + STATE_TTL_MS);
  return true;
}

/** JWKS 内存短期缓存（遇到未知 kid 时自动回源刷新，兼顾性能与密钥轮换） */
let cachedJwks: { uri: string; keys: JwkKey[]; expiresAt: number } | null = null;
const JWKS_CACHE_TTL_MS = 5 * 60 * 1000;

async function getJwksKeys(
  jwksUri: string,
  forceRefresh = false
): Promise<JwkKey[]> {
  const now = Date.now();
  if (
    !forceRefresh &&
    cachedJwks &&
    cachedJwks.uri === jwksUri &&
    cachedJwks.expiresAt > now
  ) {
    return cachedJwks.keys;
  }

  const jwksRes = await fetch(jwksUri, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  if (!jwksRes.ok) {
    throw new Error(`Failed to fetch Gexzh JWKS (HTTP ${jwksRes.status}).`);
  }

  const jwks = (await jwksRes.json()) as JwksResponse;
  const keys = Array.isArray(jwks.keys) ? jwks.keys : [];
  cachedJwks = {
    uri: jwksUri,
    keys,
    expiresAt: now + JWKS_CACHE_TTL_MS,
  };
  return keys;
}

function assertSameIssuerOrigin(urlString: unknown, fieldName: string): URL {
  if (typeof urlString !== "string" || !urlString.trim()) {
    throw new Error(`Invalid Gexzh OIDC discovery: missing ${fieldName}.`);
  }
  const parsed = new URL(urlString);
  if (parsed.origin !== GEXZH_ISSUER) {
    throw new Error(
      `Invalid Gexzh OIDC discovery: unexpected ${fieldName} origin (${parsed.origin}).`
    );
  }
  return parsed;
}

/** 读取并校验鸽小站 OIDC 发现文档 */
export async function fetchGexzhDiscovery(): Promise<GexzhDiscoveryDocument> {
  const response = await fetch(GEXZH_DISCOVERY_URL, {
    headers: { Accept: "application/json" },
    cache: "no-store",
    signal: AbortSignal.timeout(10_000),
  });

  if (!response.ok) {
    throw new Error(
      `Failed to load Gexzh OIDC discovery (HTTP ${response.status}).`
    );
  }

  const doc = (await response.json()) as Partial<GexzhDiscoveryDocument>;

  if (doc.issuer !== GEXZH_ISSUER) {
    throw new Error(`Unexpected Gexzh OIDC issuer: ${String(doc.issuer)}`);
  }

  const authorizationEndpoint = assertSameIssuerOrigin(
    doc.authorization_endpoint,
    "authorization_endpoint"
  );
  const tokenEndpoint = assertSameIssuerOrigin(
    doc.token_endpoint,
    "token_endpoint"
  );
  const jwksUri = assertSameIssuerOrigin(doc.jwks_uri, "jwks_uri");
  const userinfoEndpoint = doc.userinfo_endpoint
    ? assertSameIssuerOrigin(doc.userinfo_endpoint, "userinfo_endpoint")
    : undefined;

  return {
    issuer: doc.issuer,
    authorization_endpoint: authorizationEndpoint.toString(),
    token_endpoint: tokenEndpoint.toString(),
    jwks_uri: jwksUri.toString(),
    userinfo_endpoint: userinfoEndpoint?.toString(),
    authorization_response_iss_parameter_supported: Boolean(
      doc.authorization_response_iss_parameter_supported
    ),
  };
}

function encodeRfc6749BasicPart(value: string): string {
  return encodeURIComponent(value).replace(/%20/g, "+");
}

/** 使用 RFC 6749 client_secret_basic 表单换取 Token */
export async function exchangeGexzhCode(params: {
  tokenEndpoint: string;
  clientId: string;
  clientSecret: string;
  code: string;
  redirectUri: string;
  codeVerifier: string;
}): Promise<GexzhTokenResponse> {
  const basicCredentials = Buffer.from(
    `${encodeRfc6749BasicPart(params.clientId)}:${encodeRfc6749BasicPart(params.clientSecret)}`,
    "utf8"
  ).toString("base64");

  const body = new URLSearchParams({
    grant_type: "authorization_code",
    code: params.code,
    redirect_uri: params.redirectUri,
    code_verifier: params.codeVerifier,
  });

  const response = await fetch(params.tokenEndpoint, {
    method: "POST",
    headers: {
      Authorization: `Basic ${basicCredentials}`,
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "application/json",
    },
    body,
    cache: "no-store",
    signal: AbortSignal.timeout(12_000),
  });

  if (!response.ok) {
    throw new Error(`Gexzh token exchange failed (HTTP ${response.status}).`);
  }

  return (await response.json()) as GexzhTokenResponse;
}

function decodeBase64UrlJson<T>(segment: string, label: string): T {
  try {
    const raw = Buffer.from(segment, "base64url").toString("utf8");
    return JSON.parse(raw) as T;
  } catch {
    throw new Error(`Invalid Gexzh ID Token ${label}.`);
  }
}

function findMatchingEs256Key(keys: JwkKey[], kid: string): JwkKey | undefined {
  return keys.find(
    (key) =>
      key.kid === kid &&
      key.kty === "EC" &&
      key.crv === "P-256" &&
      (!key.use || key.use === "sig") &&
      (!key.alg || key.alg === "ES256")
  );
}

/** 使用 /oauth/jwks 验证 ID Token 的 ES256 签名与全部核心声明 */
export async function verifyGexzhIdToken(params: {
  idToken: string;
  jwksUri: string;
  expectedClientId: string;
  expectedNonce: string;
}): Promise<GexzhIdTokenClaims> {
  const parts = params.idToken.split(".");
  if (parts.length !== 3) {
    throw new Error("Malformed Gexzh ID Token.");
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  const header = decodeBase64UrlJson<{
    alg?: string;
    kid?: string;
    typ?: string;
  }>(headerB64, "header");
  const claims = decodeBase64UrlJson<GexzhIdTokenClaims>(payloadB64, "payload");

  if (header.alg !== "ES256") {
    throw new Error(
      `Unsupported Gexzh ID Token algorithm: ${String(header.alg)}`
    );
  }

  if (!header.kid || typeof header.kid !== "string") {
    throw new Error("Missing kid in Gexzh ID Token header.");
  }

  let keys = await getJwksKeys(params.jwksUri, false);
  let matchedKey = findMatchingEs256Key(keys, header.kid);
  if (!matchedKey) {
    // 密钥轮换时强制刷新一次 JWKS
    keys = await getJwksKeys(params.jwksUri, true);
    matchedKey = findMatchingEs256Key(keys, header.kid);
  }

  if (!matchedKey) {
    throw new Error(`No matching ES256 JWK found for kid=${header.kid}.`);
  }

  const publicKey = createPublicKey({
    key: matchedKey as CryptoJsonWebKey,
    format: "jwk",
  });

  const signingInput = Buffer.from(`${headerB64}.${payloadB64}`, "ascii");
  const signature = Buffer.from(signatureB64, "base64url");

  if (signature.length !== 64) {
    throw new Error("Invalid ES256 signature length on Gexzh ID Token.");
  }

  const signatureValid = verify(
    "sha256",
    signingInput,
    { key: publicKey, dsaEncoding: "ieee-p1363" },
    signature
  );

  if (!signatureValid) {
    throw new Error("Gexzh ID Token signature verification failed.");
  }

  // 校验标准 OIDC Claims: iss, aud, azp, iat, exp, nonce, sub
  if (claims.iss !== GEXZH_ISSUER) {
    throw new Error(`Invalid Gexzh ID Token issuer: ${String(claims.iss)}`);
  }

  const audList = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  if (!audList.includes(params.expectedClientId)) {
    throw new Error("Gexzh ID Token audience mismatch.");
  }
  if (audList.length > 1 && claims.azp && claims.azp !== params.expectedClientId) {
    throw new Error("Gexzh ID Token authorized party (azp) mismatch.");
  }

  const nowSec = Math.floor(Date.now() / 1000);
  const clockSkewSec = 60;

  if (
    typeof claims.exp !== "number" ||
    !Number.isFinite(claims.exp) ||
    claims.exp <= nowSec - clockSkewSec
  ) {
    throw new Error("Gexzh ID Token has expired.");
  }

  if (
    typeof claims.iat !== "number" ||
    !Number.isFinite(claims.iat) ||
    claims.iat > nowSec + clockSkewSec
  ) {
    throw new Error("Gexzh ID Token iat is invalid.");
  }

  if (claims.nonce !== params.expectedNonce) {
    throw new Error("Gexzh ID Token nonce mismatch.");
  }

  if (typeof claims.sub !== "string" || !claims.sub.trim()) {
    throw new Error("Gexzh ID Token sub is missing.");
  }

  return claims;
}

/** 可选：在包含 profile 权限时请求 /oauth/userinfo 并比对 sub */
export async function fetchGexzhUserInfo(params: {
  userinfoEndpoint: string;
  accessToken: string;
  expectedSub: string;
}): Promise<{ sub: string; nickname?: string } | null> {
  try {
    const response = await fetch(params.userinfoEndpoint, {
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      return null;
    }

    const info = (await response.json()) as {
      sub?: string;
      nickname?: string;
      name?: string;
    };

    if (info.sub !== params.expectedSub) {
      throw new Error("Gexzh userinfo sub does not match ID Token sub.");
    }

    return {
      sub: info.sub,
      nickname: info.nickname || info.name,
    };
  } catch (error) {
    if (error instanceof Error && error.message.includes("sub does not match")) {
      throw error;
    }
    return null;
  }
}

/** 仅允许站内安全相对路径，防止开放重定向 */
export function sanitizeReturnTo(
  raw: string | null | undefined,
  fallback: string
): string {
  if (!raw || typeof raw !== "string") return fallback;
  const trimmed = raw.trim();
  if (
    !trimmed.startsWith("/") ||
    trimmed.startsWith("//") ||
    trimmed.includes("\\")
  ) {
    return fallback;
  }
  try {
    const parsed = new URL(trimmed, "https://local.invalid");
    if (parsed.origin !== "https://local.invalid") return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
