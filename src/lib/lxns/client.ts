import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken, encryptToken } from "@/lib/crypto";
import type {
  LxnsApiEnvelope,
  LxnsChunithmPlayer,
  LxnsChunithmScore,
  LxnsMaimaiPlayer,
  LxnsMaimaiScore,
  LxnsUserProfile,
} from "./types";

export const LXNS_BASE_URL = "https://maimai.lxns.net";
export const LXNS_API_BASE = `${LXNS_BASE_URL}/api/v0`;
export const LXNS_TOKEN_ENDPOINT = `${LXNS_API_BASE}/oauth/token`;

export type LxnsErrorCode =
  | "NOT_CONNECTED"
  | "TOKEN_EXPIRED"
  | "MISSING_PERMISSION"
  | "RATE_LIMITED"
  | "PROVIDER_ERROR"
  | "INVALID_RESPONSE";

export class LxnsApiError extends Error {
  constructor(
    public readonly code: LxnsErrorCode,
    message: string
  ) {
    super(message);
    this.name = "LxnsApiError";
  }
}

interface StoredConnection {
  encrypted_access_token: string;
  encrypted_refresh_token: string | null;
  expires_at: string | null;
}

interface LxnsTokenPayload {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

function unwrapEnvelope<T>(payload: LxnsApiEnvelope<T> | T): T {
  if (payload && typeof payload === "object") {
    const env = payload as LxnsApiEnvelope<T>;
    if (env.success === false) {
      const code =
        env.code === 401
          ? "TOKEN_EXPIRED"
          : env.code === 403
            ? "MISSING_PERMISSION"
            : env.code === 429
              ? "RATE_LIMITED"
              : "PROVIDER_ERROR";
      throw new LxnsApiError(
        code,
        env.message
          ? `落雪查分器返回错误：${env.message}`
          : "落雪查分器返回失败状态。"
      );
    }
    if ("data" in env && env.data !== undefined) {
      return env.data as T;
    }
  }
  return payload as T;
}

async function getStoredConnection(userId: string): Promise<StoredConnection> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("provider_connections")
    .select("encrypted_access_token, encrypted_refresh_token, expires_at")
    .eq("user_id", userId)
    .eq("provider", "lxns")
    .maybeSingle();

  if (error) {
    throw new LxnsApiError("PROVIDER_ERROR", "无法读取落雪账号绑定信息。");
  }

  if (!data) {
    throw new LxnsApiError("NOT_CONNECTED", "尚未绑定落雪查分器账号。");
  }

  return data as StoredConnection;
}

const inFlightRefreshes = new Map<string, Promise<string>>();

async function performRefreshAccessToken(
  userId: string,
  connection: StoredConnection
): Promise<string> {
  if (!connection.encrypted_refresh_token) {
    throw new LxnsApiError(
      "TOKEN_EXPIRED",
      "落雪授权已过期，请点击「重新绑定」重新授权。"
    );
  }

  const clientId = process.env.LXNS_CLIENT_ID?.trim();
  const clientSecret = process.env.LXNS_CLIENT_SECRET?.trim();

  if (!clientId || !clientSecret) {
    throw new LxnsApiError(
      "PROVIDER_ERROR",
      "服务端缺少落雪 OAuth 配置，无法刷新授权。"
    );
  }

  let refreshToken: string;
  try {
    refreshToken = decryptToken(connection.encrypted_refresh_token);
  } catch {
    throw new LxnsApiError(
      "TOKEN_EXPIRED",
      "落雪刷新令牌失效，请点击「重新绑定」重新授权。"
    );
  }

  let tokenRes: Response;
  try {
    tokenRes = await fetch(LXNS_TOKEN_ENDPOINT, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        Accept: "application/json",
      },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        grant_type: "refresh_token",
        refresh_token: refreshToken,
      }),
      cache: "no-store",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new LxnsApiError(
      "PROVIDER_ERROR",
      "刷新落雪授权令牌超时，请稍后重试。"
    );
  }

  if (tokenRes.status === 400 || tokenRes.status === 401) {
    throw new LxnsApiError(
      "TOKEN_EXPIRED",
      "落雪授权已失效，请点击「重新绑定」重新授权。"
    );
  }

  if (!tokenRes.ok) {
    throw new LxnsApiError(
      "PROVIDER_ERROR",
      `刷新落雪授权失败（HTTP ${tokenRes.status}）。`
    );
  }

  const raw = (await tokenRes.json()) as
    | LxnsApiEnvelope<LxnsTokenPayload>
    | LxnsTokenPayload;
  const tokens = unwrapEnvelope<LxnsTokenPayload>(raw);

  if (!tokens?.access_token) {
    throw new LxnsApiError(
      "TOKEN_EXPIRED",
      "落雪未返回有效访问令牌，请点击「重新绑定」。"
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
    .eq("provider", "lxns");

  if (updateError) {
    console.error("Failed to persist refreshed LXNS token:", updateError);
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
): Promise<string> {
  const connection = await getStoredConnection(userId);

  const isExpired =
    Boolean(connection.expires_at) &&
    new Date(connection.expires_at as string).getTime() <= Date.now() + 30_000;

  if (forceRefresh || isExpired) {
    return refreshAccessToken(userId, connection);
  }

  try {
    return decryptToken(connection.encrypted_access_token);
  } catch {
    throw new LxnsApiError(
      "PROVIDER_ERROR",
      "落雪授权凭据解密失败，请尝试重新绑定。"
    );
  }
}

async function requestLxns<T>(path: string, accessToken: string): Promise<T> {
  let response: Response;

  try {
    response = await fetch(`${LXNS_API_BASE}${path}`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: AbortSignal.timeout(15_000),
    });
  } catch {
    throw new LxnsApiError(
      "PROVIDER_ERROR",
      "暂时无法连接落雪查分器，请稍后重试。"
    );
  }

  if (response.status === 401) {
    throw new LxnsApiError("TOKEN_EXPIRED", "落雪访问令牌无效或已过期。");
  }

  if (response.status === 403) {
    throw new LxnsApiError(
      "MISSING_PERMISSION",
      "落雪账号未授予读取该游戏成绩的权限。"
    );
  }

  if (response.status === 404) {
    throw new LxnsApiError(
      "PROVIDER_ERROR",
      "落雪账号尚未同步该游戏的玩家档案或成绩。"
    );
  }

  if (response.status === 429) {
    throw new LxnsApiError(
      "RATE_LIMITED",
      "落雪查分器请求次数已达上限，请稍后再试。"
    );
  }

  if (!response.ok) {
    let detail = "";
    try {
      const body = (await response.json()) as { message?: string };
      detail = body.message || "";
    } catch {
      // Ignore non-JSON error body.
    }

    throw new LxnsApiError(
      "PROVIDER_ERROR",
      detail
        ? `落雪查分器返回错误：${detail}`
        : `落雪查分器返回错误（HTTP ${response.status}）。`
    );
  }

  let json: LxnsApiEnvelope<T> | T;
  try {
    json = (await response.json()) as LxnsApiEnvelope<T> | T;
  } catch {
    throw new LxnsApiError(
      "INVALID_RESPONSE",
      "落雪查分器返回的数据格式无法识别。"
    );
  }
  return unwrapEnvelope<T>(json);
}

export interface AllLxnsRecordsResult {
  userProfile: LxnsUserProfile | null;
  maimaiPlayer: LxnsMaimaiPlayer | null;
  maimaiScores: LxnsMaimaiScore[] | null;
  chunithmPlayer: LxnsChunithmPlayer | null;
  chunithmScores: LxnsChunithmScore[] | null;
  warnings: {
    maimai?: string;
    chunithm?: string;
  };
}

/** 同时读取落雪查分器中的 maimai DX 与 CHUNITHM 档案及成绩 */
export async function getAllLxnsRecords(
  userId: string
): Promise<AllLxnsRecordsResult> {
  let accessToken = await getValidAccessToken(userId);

  const fetchAll = async (token: string) =>
    Promise.allSettled([
      requestLxns<LxnsUserProfile>("/user/profile", token),
      requestLxns<LxnsMaimaiPlayer>("/user/maimai/player", token),
      requestLxns<LxnsMaimaiScore[]>("/user/maimai/player/scores", token),
      requestLxns<LxnsChunithmPlayer>("/user/chunithm/player", token),
      requestLxns<LxnsChunithmScore[]>("/user/chunithm/player/scores", token),
    ]);

  let results = await fetchAll(accessToken);

  const hitExpired = results.some(
    (res) =>
      res.status === "rejected" &&
      res.reason instanceof LxnsApiError &&
      res.reason.code === "TOKEN_EXPIRED"
  );

  if (hitExpired) {
    accessToken = await getValidAccessToken(userId, true);
    results = await fetchAll(accessToken);
  }

  const [profileRes, maiPlayerRes, maiScoresRes, chuPlayerRes, chuScoresRes] =
    results;

  const userProfile =
    profileRes.status === "fulfilled" ? profileRes.value : null;
  const maimaiPlayer =
    maiPlayerRes.status === "fulfilled" ? maiPlayerRes.value : null;
  const maimaiScores =
    maiScoresRes.status === "fulfilled" ? maiScoresRes.value : null;
  const chunithmPlayer =
    chuPlayerRes.status === "fulfilled" ? chuPlayerRes.value : null;
  const chunithmScores =
    chuScoresRes.status === "fulfilled" ? chuScoresRes.value : null;

  if (!maimaiScores && !chunithmScores && !maimaiPlayer && !chunithmPlayer) {
    if (maiScoresRes.status === "rejected") throw maiScoresRes.reason;
    if (chuScoresRes.status === "rejected") throw chuScoresRes.reason;
    throw new LxnsApiError(
      "PROVIDER_ERROR",
      "未能从落雪查分器读取到任何游戏数据。"
    );
  }

  const warnings: { maimai?: string; chunithm?: string } = {};

  if (maiScoresRes.status === "rejected") {
    warnings.maimai =
      maiScoresRes.reason instanceof Error
        ? maiScoresRes.reason.message
        : "暂时无法读取 maimai DX 成绩。";
  } else if (maiPlayerRes.status === "rejected") {
    warnings.maimai =
      maiPlayerRes.reason instanceof Error
        ? `已读取成绩，但玩家总 Rating 获取失败：${maiPlayerRes.reason.message}`
        : "已读取成绩，但暂时无法获取 maimai DX 玩家总 Rating。";
  }

  if (chuScoresRes.status === "rejected") {
    warnings.chunithm =
      chuScoresRes.reason instanceof Error
        ? chuScoresRes.reason.message
        : "暂时无法读取 CHUNITHM 成绩。";
  } else if (chuPlayerRes.status === "rejected") {
    warnings.chunithm =
      chuPlayerRes.reason instanceof Error
        ? `已读取成绩，但玩家总 Rating 获取失败：${chuPlayerRes.reason.message}`
        : "已读取成绩，但暂时无法获取 CHUNITHM 玩家总 Rating。";
  }

  return {
    userProfile,
    maimaiPlayer,
    maimaiScores,
    chunithmPlayer,
    chunithmScores,
    warnings,
  };
}
