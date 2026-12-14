import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/crypto";
import type {
  WaterfishMaimaiResponse,
  WaterfishChunithmResponse,
} from "./types";

const AUTH_ISSUER = "https://auth.diving-fish.com";
const API_BASE = "https://www.diving-fish.com/api";

export type WaterfishErrorCode =
  | "NOT_CONNECTED"
  | "TOKEN_EXPIRED"
  | "MISSING_PERMISSION"
  | "RATE_LIMITED"
  | "PROVIDER_ERROR"
  | "INVALID_RESPONSE";

export class WaterfishApiError extends Error {
  constructor(
    public readonly code: WaterfishErrorCode,
    message: string
  ) {
    super(message);
    this.name = "WaterfishApiError";
  }
}

interface StoredConnection {
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  expires_at: string | null;
}

interface RefreshTokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

async function getStoredConnection(userId: string): Promise<StoredConnection> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("provider_connections")
    .select("encrypted_access_token, encrypted_refresh_token, expires_at")
    .eq("user_id", userId)
    .eq("provider", "waterfish")
    .maybeSingle();

  if (error) {
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      "无法读取水鱼账号绑定信息。"
    );
  }

  if (!data) {
    throw new WaterfishApiError(
      "NOT_CONNECTED",
      "尚未绑定水鱼账号。"
    );
  }

  return data as StoredConnection;
}

const inFlightRefreshes = new Map<string, Promise<string>>();

async function performRefreshAccessToken(
  userId: string,
  connection: StoredConnection
): Promise<string> {
  if (!connection.encrypted_refresh_token) {
    throw new WaterfishApiError(
      "TOKEN_EXPIRED",
      "水鱼授权已过期，请点击「重新绑定」重新授权。"
    );
  }

  const clientId = process.env.WATERFISH_CLIENT_ID?.trim();
  const clientSecret = process.env.WATERFISH_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      "服务端缺少水鱼 OAuth 配置，无法刷新授权。"
    );
  }

  let refreshToken: string;
  try {
    refreshToken = decryptToken(connection.encrypted_refresh_token);
  } catch {
    throw new WaterfishApiError(
      "TOKEN_EXPIRED",
      "水鱼刷新令牌失效，请点击「重新绑定」重新授权。"
    );
  }

  let tokenEndpoint: URL;
  try {
    const discoveryRes = await fetch(
      `${AUTH_ISSUER}/.well-known/openid-configuration`,
      { cache: "no-store", signal: AbortSignal.timeout(10_000) }
    );

    if (!discoveryRes.ok) {
      throw new Error(`Discovery HTTP ${discoveryRes.status}`);
    }

    const discovery = await discoveryRes.json();
    if (typeof discovery.token_endpoint !== "string") {
      throw new Error("Missing token_endpoint");
    }

    tokenEndpoint = new URL(discovery.token_endpoint);
    if (tokenEndpoint.origin !== AUTH_ISSUER) {
      throw new Error("Unexpected token endpoint origin");
    }
  } catch {
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      "暂时无法连接水鱼认证服务以刷新令牌，请稍后重试。"
    );
  }

  let tokenRes: Response;
  try {
    tokenRes = await fetch(tokenEndpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        refresh_token: refreshToken,
        client_id: clientId,
        client_secret: clientSecret,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      "刷新水鱼授权令牌超时，请稍后重试。"
    );
  }

  if (tokenRes.status === 400 || tokenRes.status === 401) {
    throw new WaterfishApiError(
      "TOKEN_EXPIRED",
      "水鱼授权已失效，请点击「重新绑定」重新授权。"
    );
  }

  if (!tokenRes.ok) {
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      `刷新水鱼授权失败（HTTP ${tokenRes.status}）。`
    );
  }

  const tokens = (await tokenRes.json()) as RefreshTokenResponse;
  if (!tokens.access_token) {
    throw new WaterfishApiError(
      "TOKEN_EXPIRED",
      "水鱼未返回有效访问令牌，请点击「重新绑定」。"
    );
  }

  const nextExpiresAt =
    typeof tokens.expires_in === "number" &&
    Number.isFinite(tokens.expires_in) &&
    tokens.expires_in > 0
      ? new Date(Date.now() + tokens.expires_in * 1000).toISOString()
      : null;

  const updatePayload: Record<string, string | null> = {
    encrypted_access_token: encryptToken(tokens.access_token),
    expires_at: nextExpiresAt,
    updated_at: new Date().toISOString(),
  };

  if (tokens.refresh_token) {
    updatePayload.encrypted_refresh_token = encryptToken(tokens.refresh_token);
  }

  const supabase = createAdminClient();
  const { error: updateError } = await supabase
    .from("provider_connections")
    .update(updatePayload)
    .eq("user_id", userId)
    .eq("provider", "waterfish");

  if (updateError) {
    console.error("Failed to persist refreshed Waterfish token:", updateError);
  }

  return tokens.access_token;
}

function refreshAccessToken(
  userId: string,
  connection: StoredConnection
): Promise<string> {
  const existing = inFlightRefreshes.get(userId);
  if (existing) return existing;

  const task = performRefreshAccessToken(userId, connection).finally(() => {
    inFlightRefreshes.delete(userId);
  });
  inFlightRefreshes.set(userId, task);
  return task;
}

async function getValidAccessToken(
  userId: string,
  forceRefresh = false
): Promise<{ accessToken: string; connection: StoredConnection }> {
  const connection = await getStoredConnection(userId);

  const isExpired =
    Boolean(connection.expires_at) &&
    new Date(connection.expires_at as string).getTime() <= Date.now() + 30_000;

  if (forceRefresh || isExpired) {
    const refreshed = await refreshAccessToken(userId, connection);
    return { accessToken: refreshed, connection };
  }

  try {
    return {
      accessToken: decryptToken(connection.encrypted_access_token),
      connection,
    };
  } catch {
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      "水鱼授权凭据解密失败，请尝试重新绑定。"
    );
  }
}

async function requestRecords<T>(
  endpoint: string,
  accessToken: string
): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${API_BASE}/${endpoint}/player/records`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      "暂时无法连接水鱼查分器，请稍后重试。"
    );
  }

  if (response.status === 401) {
    throw new WaterfishApiError(
      "TOKEN_EXPIRED",
      "水鱼访问令牌无效或已过期。"
    );
  }

  if (response.status === 403) {
    throw new WaterfishApiError(
      "MISSING_PERMISSION",
      "水鱼账号未授予读取该游戏成绩的权限，或尚未同意查分器用户协议。"
    );
  }

  if (response.status === 429) {
    throw new WaterfishApiError(
      "RATE_LIMITED",
      "水鱼查分器请求次数已达上限，请稍后再试。"
    );
  }

  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as {
        message?: string;
        msg?: string;
      };
      detail = body.message || body.msg || "";
    } catch {
      // Ignore non-JSON error responses.
    }

    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      detail
        ? `水鱼查分器返回错误：${detail}`
        : `水鱼查分器返回错误（HTTP ${response.status}）。`
    );
  }

  try {
    return (await response.json()) as T;
  } catch {
    throw new WaterfishApiError(
      "INVALID_RESPONSE",
      "水鱼查分器返回的数据格式无法识别。"
    );
  }
}

async function requestRecordsWithRefresh<T>(
  userId: string,
  endpoint: string,
  initialToken: string
): Promise<T> {
  try {
    return await requestRecords<T>(endpoint, initialToken);
  } catch (error) {
    if (error instanceof WaterfishApiError && error.code === "TOKEN_EXPIRED") {
      const { accessToken: refreshedToken } = await getValidAccessToken(
        userId,
        true
      );
      return requestRecords<T>(endpoint, refreshedToken);
    }
    throw error;
  }
}

/** 获取用户完整的 maimai DX 成绩 */
export async function getMaimaiRecords(
  userId: string
): Promise<WaterfishMaimaiResponse> {
  const { accessToken } = await getValidAccessToken(userId);
  return requestRecordsWithRefresh<WaterfishMaimaiResponse>(
    userId,
    "maimaidxprober",
    accessToken
  );
}

/** 获取用户完整的 CHUNITHM 成绩 */
export async function getChunithmRecords(
  userId: string
): Promise<WaterfishChunithmResponse> {
  const { accessToken } = await getValidAccessToken(userId);
  return requestRecordsWithRefresh<WaterfishChunithmResponse>(
    userId,
    "chunithmprober",
    accessToken
  );
}

export interface AllWaterfishRecordsResult {
  maimai: WaterfishMaimaiResponse | null;
  chunithm: WaterfishChunithmResponse | null;
  warnings: {
    maimai?: string;
    chunithm?: string;
  };
}

/** 同时获取两个游戏的完整成绩（单个游戏无数据或未授权时不影响另一款游戏读取） */
export async function getAllWaterfishRecords(
  userId: string
): Promise<AllWaterfishRecordsResult> {
  let { accessToken } = await getValidAccessToken(userId);

  const fetchBoth = async (token: string) =>
    Promise.allSettled([
      requestRecords<WaterfishMaimaiResponse>("maimaidxprober", token),
      requestRecords<WaterfishChunithmResponse>("chunithmprober", token),
    ]);

  let [maimaiRes, chunithmRes] = await fetchBoth(accessToken);

  const hitExpired =
    (maimaiRes.status === "rejected" &&
      maimaiRes.reason instanceof WaterfishApiError &&
      maimaiRes.reason.code === "TOKEN_EXPIRED") ||
    (chunithmRes.status === "rejected" &&
      chunithmRes.reason instanceof WaterfishApiError &&
      chunithmRes.reason.code === "TOKEN_EXPIRED");

  if (hitExpired) {
    const refreshed = await getValidAccessToken(userId, true);
    accessToken = refreshed.accessToken;
    [maimaiRes, chunithmRes] = await fetchBoth(accessToken);
  }

  const maimai = maimaiRes.status === "fulfilled" ? maimaiRes.value : null;
  const chunithm =
    chunithmRes.status === "fulfilled" ? chunithmRes.value : null;

  // 两个游戏都失败时，直接抛出首个错误
  if (!maimai && !chunithm) {
    if (maimaiRes.status === "rejected") throw maimaiRes.reason;
    if (chunithmRes.status === "rejected") throw chunithmRes.reason;
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      "未能从水鱼查分器读取到任何成绩。"
    );
  }

  const warnings: { maimai?: string; chunithm?: string } = {};

  if (maimaiRes.status === "rejected") {
    warnings.maimai =
      maimaiRes.reason instanceof Error
        ? maimaiRes.reason.message
        : "暂时无法读取 maimai DX 成绩。";
  }

  if (chunithmRes.status === "rejected") {
    warnings.chunithm =
      chunithmRes.reason instanceof Error
        ? chunithmRes.reason.message
        : "暂时无法读取 CHUNITHM 成绩。";
  }

  return {
    maimai,
    chunithm,
    warnings,
  };
}
