import { NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import {
  getAllWaterfishRecords,
  WaterfishApiError,
} from "@/lib/waterfish/client";
import { normalizeAllWaterfishRecords } from "@/lib/waterfish/normalize";


export async function GET() {
  await connection();
  try {
    // 必须是已登录用户，只能读取自己的水鱼成绩。
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "请先登录后再读取水鱼成绩。", code: "UNAUTHORIZED" },
        { status: 401 }
      );
    }

    const { maimai, chunithm } = await getAllWaterfishRecords(user.id);

    const records = normalizeAllWaterfishRecords(maimai, chunithm);

    return NextResponse.json(
      {
        success: true,
        profile: {
          username: maimai.username || chunithm.username,
          nickname: maimai.nickname || chunithm.nickname,
          maimaiRating: maimai.rating,
          chunithmRating: chunithm.rating,
        },
        counts: {
          maimai: maimai.records.length,
          chunithm: chunithm.records.best.length,
          total: records.length,
        },
        records,
      },
      {
        headers: {
          "Cache-Control": "private, no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    if (error instanceof WaterfishApiError) {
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

    console.error("Waterfish records API error:", error);

    return NextResponse.json(
      {
        error: "读取水鱼成绩时发生未知错误，请稍后重试。",
        code: "INTERNAL_ERROR",
      },
      { status: 500 }
    );
  }
}
