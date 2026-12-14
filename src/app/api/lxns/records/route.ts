import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { getAllLxnsRecords, LxnsApiError } from "@/lib/lxns/client";
import {
  normalizeLxnsChunithmScores,
  normalizeLxnsMaimaiScores,
} from "@/lib/lxns/normalize";

export async function GET() {
  await connection();
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "请先登录后再读取落雪成绩。", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    const {
      userProfile,
      maimaiPlayer,
      maimaiScores,
      chunithmPlayer,
      chunithmScores,
      warnings,
    } = await getAllLxnsRecords(user.id);

    const maimaiRecords = normalizeLxnsMaimaiScores(maimaiScores);
    const chunithmRecords = normalizeLxnsChunithmScores(chunithmScores);
    const records = [...maimaiRecords, ...chunithmRecords];

    return NextResponse.json(
      {
        success: true,
        profile: {
          username: userProfile?.name || "",
          nickname:
            maimaiPlayer?.name ||
            chunithmPlayer?.name ||
            userProfile?.name ||
            "",
          maimaiRating:
            typeof maimaiPlayer?.rating === "number" ? maimaiPlayer.rating : 0,
          chunithmRating:
            typeof chunithmPlayer?.rating === "number"
              ? chunithmPlayer.rating
              : 0,
        },
        counts: {
          maimai: maimaiRecords.length,
          chunithm: chunithmRecords.length,
          total: records.length,
        },
        warnings,
        records,
      },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    if (error instanceof LxnsApiError) {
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

      return NextResponse.json(
        {
          error: error.message,
          code: error.code,
        },
        { status }
      );
    }

    console.error("LXNS records API error:", error);

    return NextResponse.json(
      {
        error: "读取落雪成绩时发生未知错误，请稍后重试。",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}
