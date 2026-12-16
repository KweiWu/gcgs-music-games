import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  getAllWaterfishRecords,
  WaterfishApiError,
} from "@/lib/waterfish/client";
import {
  normalizeChunithmRecords,
  normalizeMaimaiRecords,
} from "@/lib/waterfish/normalize";
import { getAllLxnsRecords, LxnsApiError } from "@/lib/lxns/client";
import {
  normalizeLxnsChunithmScores,
  normalizeLxnsMaimaiScores,
} from "@/lib/lxns/normalize";

type ProviderName = "waterfish" | "lxns";
type InputGame = "maimai" | "chunithm";
type DbGame = "maimai_dx" | "chunithm";

interface SyncRequestBody {
  provider?: unknown;
  game?: unknown;
  /** 不传或为 true 时自动取该游戏单曲 Rating 最高的最佳成绩 */
  useBest?: unknown;
  songId?: unknown;
  chartId?: unknown;
  songTitle?: unknown;
  difficultyIndex?: unknown;
  chartType?: unknown;
}

interface VerifiedRecord {
  songTitle: string;
  difficulty: string;
  difficultyIndex: number;
  chartType?: string;
  score: number;
  playerRating: number;
  externalChartId: string;
}

function clampScore(score: number): number {
  const intScore = Math.round(Number(score) || 0);
  return Math.max(0, Math.min(1_100_000, intScore));
}

function normalizeDifficultyForDb(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return "MASTER";
  if (/^re:?master$/i.test(trimmed)) return "Re:MASTER";
  return trimmed.toUpperCase().slice(0, 32);
}

function normalizeSongTitleForDb(raw: string): string {
  const trimmed = raw.trim();
  return (trimmed || "未知曲目").slice(0, 120);
}

function buildExternalChartId(params: {
  game: DbGame;
  songId?: number;
  chartId?: string | number;
  songTitle: string;
  difficultyIndex: number;
  chartType?: string;
}): string {
  if (
    params.chartId !== undefined &&
    params.chartId !== null &&
    String(params.chartId).trim() !== ""
  ) {
    return `${params.game}:cid:${String(params.chartId).trim()}`;
  }
  if (typeof params.songId === "number" && Number.isFinite(params.songId)) {
    const typePart = params.chartType ? `:${params.chartType.toUpperCase()}` : "";
    return `${params.game}:sid:${params.songId}${typePart}:lv:${params.difficultyIndex}`;
  }
  return `${params.game}:title:${params.songTitle.toLowerCase()}:lv:${params.difficultyIndex}`;
}

function isMissingSchemaObjectError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "PGRST204" ||
    code === "42P01" ||
    code === "42703" ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the 'chart_id' column") ||
    msg.includes("does not exist")
  );
}

async function resolveOrCreateChartId(params: {
  provider: ProviderName;
  game: DbGame;
  songTitle: string;
  difficulty: string;
  externalChartId: string;
}): Promise<string | null> {
  const admin = createAdminClient();

  // 1. 先按外部谱面映射表查找
  const { data: extMatch, error: extError } = await admin
    .from("chart_external_ids")
    .select("chart_id")
    .eq("provider", params.provider)
    .eq("game", params.game)
    .eq("external_chart_id", params.externalChartId)
    .maybeSingle();

  if (isMissingSchemaObjectError(extError)) {
    return null;
  }

  if (extMatch?.chart_id) {
    return extMatch.chart_id as string;
  }

  // 2. 再按正式/手动曲目名称 + 难度精确查找
  const { data: candidates, error: chartsError } = await admin
    .from("charts")
    .select("id, song_title, difficulty, identity_type")
    .eq("game", params.game)
    .in("identity_type", ["official", "manual"]);

  if (isMissingSchemaObjectError(chartsError)) {
    return null;
  }

  const normalizedTitle = params.songTitle.trim().toLowerCase();
  const normalizedDifficulty = params.difficulty.trim().toUpperCase();

  const existingChart = (candidates ?? []).find(
    (chart) =>
      String(chart.song_title).trim().toLowerCase() === normalizedTitle &&
      String(chart.difficulty).trim().toUpperCase() === normalizedDifficulty
  );

  let chartId = existingChart?.id as string | undefined;

  // 3. 若曲库暂无此谱面，自动创建 official 谱面记录
  if (!chartId) {
    const { data: createdChart, error: createChartError } = await admin
      .from("charts")
      .insert({
        game: params.game,
        song_title: params.songTitle,
        difficulty: params.difficulty,
        identity_type: "official",
      })
      .select("id")
      .single();

    if (isMissingSchemaObjectError(createChartError)) {
      return null;
    }

    if (createChartError || !createdChart?.id) {
      throw new Error(
        `自动创建曲目记录失败：${createChartError?.message || "unknown error"}`
      );
    }

    chartId = createdChart.id as string;
  }

  // 4. 写入外部 ID 映射，便于后续直接命中
  await admin.from("chart_external_ids").upsert(
    {
      chart_id: chartId,
      game: params.game,
      provider: params.provider,
      external_chart_id: params.externalChartId,
    },
    { onConflict: "provider,game,external_chart_id" }
  );

  return chartId;
}

export async function POST(request: NextRequest) {
  await connection();

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "请先登录后再上传查分器成绩。" },
        { status: 401 }
      );
    }

    let body: SyncRequestBody;
    try {
      body = (await request.json()) as SyncRequestBody;
    } catch {
      return NextResponse.json({ error: "无效的请求格式。" }, { status: 400 });
    }

    const provider =
      body.provider === "waterfish" || body.provider === "lxns"
        ? (body.provider as ProviderName)
        : null;
    const inputGame =
      body.game === "maimai" || body.game === "chunithm"
        ? (body.game as InputGame)
        : null;

    if (!provider || !inputGame) {
      return NextResponse.json(
        { error: "请指定有效的查分器来源与游戏类型。" },
        { status: 400 }
      );
    }

    const dbGame: DbGame = inputGame === "maimai" ? "maimai_dx" : "chunithm";
    const useBest = body.useBest === true;

    // 检查学生状态与学籍认证（与排行榜显示资格一致）
    const admin = createAdminClient();
    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("account_status, student_verification_status, class_name")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return NextResponse.json(
        { error: "无法读取个人资料，请稍后重试。" },
        { status: 500 }
      );
    }

    if (
      profile.account_status !== "active" ||
      profile.student_verification_status !== "verified" ||
      !profile.class_name?.trim()
    ) {
      return NextResponse.json(
        { error: "请先完成学籍认证（或绑定鸽小站免认证），才能上传成绩到排行榜。" },
        { status: 403 }
      );
    }

    // 服务端直接从对应查分器拉取真实成绩与玩家总 Rating
    let verified: VerifiedRecord | null = null;

    if (provider === "waterfish") {
      const { maimai, chunithm } = await getAllWaterfishRecords(user.id);

      if (inputGame === "maimai") {
        const list = normalizeMaimaiRecords(maimai);
        if (list.length === 0) {
          return NextResponse.json(
            { error: "未在水鱼查分器中找到 maimai DX 成绩。" },
            { status: 404 }
          );
        }

        const matched = useBest
          ? list[0]
          : list.find((item) => {
              const sameSong =
                body.songId !== undefined && item.songId !== undefined
                  ? Number(item.songId) === Number(body.songId)
                  : item.songTitle === String(body.songTitle ?? "");
              const sameDiff =
                body.difficultyIndex !== undefined
                  ? item.difficultyIndex === Number(body.difficultyIndex)
                  : true;
              const sameType =
                typeof body.chartType === "string" && body.chartType && item.chartType
                  ? item.chartType.toUpperCase() === body.chartType.toUpperCase()
                  : true;
              return sameSong && sameDiff && sameType;
            });

        if (!matched) {
          return NextResponse.json(
            { error: "未在水鱼查分器中核验到该条 maimai DX 成绩，请刷新后重试。" },
            { status: 404 }
          );
        }

        const playerRating = Math.min(
          16500,
          Math.max(0, Math.floor(Number(maimai?.rating ?? 0)))
        );

        verified = {
          songTitle: normalizeSongTitleForDb(matched.songTitle),
          difficulty: normalizeDifficultyForDb(matched.difficulty),
          difficultyIndex: matched.difficultyIndex,
          chartType: matched.chartType,
          score: clampScore(matched.score),
          playerRating,
          externalChartId: buildExternalChartId({
            game: dbGame,
            songId: matched.songId,
            songTitle: matched.songTitle,
            difficultyIndex: matched.difficultyIndex,
            chartType: matched.chartType,
          }),
        };
      } else {
        const list = normalizeChunithmRecords(chunithm);
        if (list.length === 0) {
          return NextResponse.json(
            { error: "未在水鱼查分器中找到 CHUNITHM 成绩。" },
            { status: 404 }
          );
        }

        const matched = useBest
          ? list[0]
          : list.find((item) => {
              if (
                body.chartId !== undefined &&
                body.chartId !== null &&
                item.chartId !== undefined
              ) {
                return String(item.chartId) === String(body.chartId);
              }
              const sameSong =
                body.songId !== undefined && item.songId !== undefined
                  ? Number(item.songId) === Number(body.songId)
                  : item.songTitle === String(body.songTitle ?? "");
              const sameDiff =
                body.difficultyIndex !== undefined
                  ? item.difficultyIndex === Number(body.difficultyIndex)
                  : true;
              return sameSong && sameDiff;
            });

        if (!matched) {
          return NextResponse.json(
            { error: "未在水鱼查分器中核验到该条 CHUNITHM 成绩，请刷新后重试。" },
            { status: 404 }
          );
        }

        const playerRating = Math.min(
          17.502,
          Math.max(0, Number(Number(chunithm?.rating ?? 0).toFixed(3)))
        );

        verified = {
          songTitle: normalizeSongTitleForDb(matched.songTitle),
          difficulty: normalizeDifficultyForDb(matched.difficulty),
          difficultyIndex: matched.difficultyIndex,
          score: clampScore(matched.score),
          playerRating,
          externalChartId: buildExternalChartId({
            game: dbGame,
            chartId: matched.chartId,
            songId: matched.songId,
            songTitle: matched.songTitle,
            difficultyIndex: matched.difficultyIndex,
          }),
        };
      }
    } else {
      const { maimaiPlayer, maimaiScores, chunithmPlayer, chunithmScores } =
        await getAllLxnsRecords(user.id);

      if (inputGame === "maimai") {
        const list = normalizeLxnsMaimaiScores(maimaiScores);
        if (list.length === 0) {
          return NextResponse.json(
            { error: "未在落雪查分器中找到 maimai DX 成绩。" },
            { status: 404 }
          );
        }

        const matched = useBest
          ? list[0]
          : list.find((item) => {
              const sameSong =
                body.songId !== undefined && item.songId !== undefined
                  ? Number(item.songId) === Number(body.songId)
                  : item.songTitle === String(body.songTitle ?? "");
              const sameDiff =
                body.difficultyIndex !== undefined
                  ? item.difficultyIndex === Number(body.difficultyIndex)
                  : true;
              const sameType =
                typeof body.chartType === "string" && body.chartType && item.chartType
                  ? item.chartType.toUpperCase() === body.chartType.toUpperCase()
                  : true;
              return sameSong && sameDiff && sameType;
            });

        if (!matched) {
          return NextResponse.json(
            { error: "未在落雪查分器中核验到该条 maimai DX 成绩，请刷新后重试。" },
            { status: 404 }
          );
        }

        const playerRating = Math.min(
          16500,
          Math.max(0, Math.floor(Number(maimaiPlayer?.rating ?? 0)))
        );

        verified = {
          songTitle: normalizeSongTitleForDb(matched.songTitle),
          difficulty: normalizeDifficultyForDb(matched.difficulty),
          difficultyIndex: matched.difficultyIndex,
          chartType: matched.chartType,
          score: clampScore(matched.score),
          playerRating,
          externalChartId: buildExternalChartId({
            game: dbGame,
            songId: matched.songId,
            songTitle: matched.songTitle,
            difficultyIndex: matched.difficultyIndex,
            chartType: matched.chartType,
          }),
        };
      } else {
        const list = normalizeLxnsChunithmScores(chunithmScores);
        if (list.length === 0) {
          return NextResponse.json(
            { error: "未在落雪查分器中找到 CHUNITHM 成绩。" },
            { status: 404 }
          );
        }

        const matched = useBest
          ? list[0]
          : list.find((item) => {
              const sameSong =
                body.songId !== undefined && item.songId !== undefined
                  ? Number(item.songId) === Number(body.songId)
                  : item.songTitle === String(body.songTitle ?? "");
              const sameDiff =
                body.difficultyIndex !== undefined
                  ? item.difficultyIndex === Number(body.difficultyIndex)
                  : true;
              return sameSong && sameDiff;
            });

        if (!matched) {
          return NextResponse.json(
            { error: "未在落雪查分器中核验到该条 CHUNITHM 成绩，请刷新后重试。" },
            { status: 404 }
          );
        }

        const playerRating = Math.min(
          17.502,
          Math.max(0, Number(Number(chunithmPlayer?.rating ?? 0).toFixed(3)))
        );

        verified = {
          songTitle: normalizeSongTitleForDb(matched.songTitle),
          difficulty: normalizeDifficultyForDb(matched.difficulty),
          difficultyIndex: matched.difficultyIndex,
          score: clampScore(matched.score),
          playerRating,
          externalChartId: buildExternalChartId({
            game: dbGame,
            songId: matched.songId,
            songTitle: matched.songTitle,
            difficultyIndex: matched.difficultyIndex,
          }),
        };
      }
    }

    const chartId = await resolveOrCreateChartId({
      provider,
      game: dbGame,
      songTitle: verified.songTitle,
      difficulty: verified.difficulty,
      externalChartId: verified.externalChartId,
    });

    const nowIso = new Date().toISOString();
    const today = nowIso.slice(0, 10);
    const providerLabel = provider === "waterfish" ? "水鱼查分器" : "落雪查分器";

    const baseInsertPayload: Record<string, unknown> = {
      user_id: user.id,
      game: dbGame,
      song_title: verified.songTitle,
      difficulty: verified.difficulty,
      score: verified.score,
      rating: verified.playerRating,
      achieved_on: today,
      evidence_path: null,
      submitter_note: `通过${providerLabel} OAuth 同步上传`,
      status: "approved",
      reviewer_id: user.id,
      reviewer_note: `服务端通过${providerLabel} OAuth 实时核验自动通过`,
      reviewed_at: nowIso,
    };

    const insertPayload = chartId
      ? { ...baseInsertPayload, chart_id: chartId }
      : baseInsertPayload;

    let { data: inserted, error: insertError } = await admin
      .from("score_submissions")
      .insert(insertPayload)
      .select("id")
      .single();

    // 若数据库尚未添加 chart_id 列，自动降级为不含 chart_id 的插入
    if (insertError && chartId && isMissingSchemaObjectError(insertError)) {
      const retry = await admin
        .from("score_submissions")
        .insert(baseInsertPayload)
        .select("id")
        .single();
      inserted = retry.data;
      insertError = retry.error;
    }

    if (insertError || !inserted?.id) {
      console.error("Failed to insert provider score submission:", insertError);
      return NextResponse.json(
        { error: `成绩上传失败：${insertError?.message || "unknown error"}` },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      submissionId: inserted.id,
      message: `已成功上传「${verified.songTitle}（${verified.difficulty}）」（Rating ${verified.playerRating}）到全校排行榜！`,
      uploaded: {
        game: dbGame,
        songTitle: verified.songTitle,
        difficulty: verified.difficulty,
        score: verified.score,
        rating: verified.playerRating,
      },
    });
  } catch (error) {
    if (error instanceof WaterfishApiError || error instanceof LxnsApiError) {
      const status =
        error.code === "NOT_CONNECTED"
          ? 404
          : error.code === "TOKEN_EXPIRED"
            ? 401
            : error.code === "MISSING_PERMISSION"
              ? 403
              : error.code === "RATE_LIMITED"
                ? 429
                : 502;
      return NextResponse.json({ error: error.message }, { status });
    }

    console.error("Sync score from provider error:", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "上传查分器成绩时发生未知错误，请稍后重试。",
      },
      { status: 500 }
    );
  }
}
