import "server-only";

import { createAdminClient } from "@/lib/supabase/admin";
import { decryptToken } from "@/lib/crypto";
import type {
  WaterfishMaimaiResponse,
  WaterfishChunithmResponse,
} from "./types";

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
  expires_at: string | null;
}

async function getAccessToken(userId: string): Promise<string> {
  const supabase = createAdminClient();

  const { data, error } = await supabase
    .from("provider_connections")
    .select("encrypted_access_token, expires_at")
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

  const connection = data as StoredConnection;

  if (
    connection.expires_at &&
    new Date(connection.expires_at).getTime() <= Date.now() + 30_000
  ) {
    throw new WaterfishApiError(
      "TOKEN_EXPIRED",
      "水鱼授权已过期，需要刷新授权令牌。"
    );
  }

  try {
    return decryptToken(connection.encrypted_access_token);
  } catch {
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      "水鱼授权凭据解密失败。"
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
    throw new WaterfishApiError(
      "PROVIDER_ERROR",
      `水鱼查分器返回错误（HTTP ${response.status}）。`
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

/** 获取用户完整的 maimai DX 成绩 */
export async function getMaimaiRecords(
  userId: string
): Promise<WaterfishMaimaiResponse> {
  const accessToken = await getAccessToken(userId);

  return requestRecords<WaterfishMaimaiResponse>(
    "maimaidxprober",
    accessToken
  );
}

/** 获取用户完整的 CHUNITHM 成绩 */
export async function getChunithmRecords(
  userId: string
): Promise<WaterfishChunithmResponse> {
  const accessToken = await getAccessToken(userId);

  return requestRecords<WaterfishChunithmResponse>(
    "chunithmprober",
    accessToken
  );
}

/** 同时获取两个游戏的完整成绩 */
export async function getAllWaterfishRecords(userId: string) {
  const accessToken = await getAccessToken(userId);

  const [maimai, chunithm] = await Promise.all([
    requestRecords<WaterfishMaimaiResponse>(
      "maimaidxprober",
      accessToken
    ),
    requestRecords<WaterfishChunithmResponse>(
      "chunithmprober",
      accessToken
    ),
  ]);

  return {
    maimai,
    chunithm,
  };
}
