
"use client";

import { useState } from "react";

type WaterfishRecord = {
  game: "maimai" | "chunithm";
  songTitle: string;
  difficulty: string;
  difficultyIndex: number;
  score: number;
  rating: number;
  chartConstant: number;
  achievementRate?: number;
  dxScore?: number;
  comboStatus?: string;
  syncStatus?: string;
  chartId?: string | number;
  songId?: number;
};

type RecordsResponse = {
  success: boolean;
  profile: {
    username: string;
    nickname: string;
    maimaiRating: number;
    chunithmRating: number;
  };
  counts: {
    maimai: number;
    chunithm: number;
    total: number;
  };
  records: WaterfishRecord[];
  error?: string;
  code?: string;
};

type GameTab = "maimai" | "chunithm";

export default function WaterfishRecordsPreview() {
  const [data, setData] = useState<RecordsResponse | null>(null);
  const [activeGame, setActiveGame] = useState<GameTab>("maimai");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function loadRecords() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/waterfish/records", {
        method: "GET",
        cache: "no-store",
      });

      const result = (await response.json()) as RecordsResponse;

      if (!response.ok || !result.success) {
        throw new Error(result.error || "读取水鱼成绩失败。");
      }

      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "发生未知错误，请稍后重试。"
      );
    } finally {
      setLoading(false);
    }
  }

  const records =
    data?.records.filter((record) => record.game === activeGame) ?? [];

  const currentCount =
    activeGame === "maimai"
      ? data?.counts.maimai
      : data?.counts.chunithm;

  return (
    <section className="mt-6 rounded-2xl border border-[#D5F0F2] bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-sm text-[#7899A1]">
            WATERFISH RECORDS
          </p>
          <h2 className="mt-1 text-xl font-bold">
            水鱼成绩预览
          </h2>
        </div>

        <button
          type="button"
          onClick={loadRecords}
          disabled={loading}
          className="rounded-xl bg-[#168FA5] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#11788A] disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading
            ? "正在读取..."
            : data
              ? "刷新成绩"
              : "读取我的成绩"}
        </button>
      </div>

      <p className="mt-2 text-sm text-[#7899A1]">
        从已绑定的水鱼账号读取成绩，仅供查看，不会自动提交到排行榜。
      </p>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="mt-5 rounded-xl bg-[#F0FBFC] p-4">
            <p className="text-sm text-[#7899A1]">
              水鱼账号
            </p>
            <p className="mt-1 font-bold">
              {data.profile.nickname || data.profile.username}
            </p>
            <p className="mt-2 text-xs text-[#7899A1]">
              共读取 {data.counts.total} 条成绩
            </p>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => setActiveGame("maimai")}
              className={`rounded-xl border p-3 text-left transition ${
                activeGame === "maimai"
                  ? "border-[#168FA5] bg-[#EAF9FA]"
                  : "border-[#D5F0F2] bg-white"
              }`}
            >
              <p className="text-sm font-bold">maimai DX</p>
              <p className="mt-1 text-xs text-[#7899A1]">
                {data.counts.maimai} 条成绩
              </p>
              <p className="mt-2 text-lg font-bold">
                {data.profile.maimaiRating}
              </p>
              <p className="text-xs text-[#7899A1]">Rating</p>
            </button>

            <button
              type="button"
              onClick={() => setActiveGame("chunithm")}
              className={`rounded-xl border p-3 text-left transition ${
                activeGame === "chunithm"
                  ? "border-[#168FA5] bg-[#EAF9FA]"
                  : "border-[#D5F0F2] bg-white"
              }`}
            >
              <p className="text-sm font-bold">CHUNITHM</p>
              <p className="mt-1 text-xs text-[#7899A1]">
                {data.counts.chunithm} 条成绩
              </p>
              <p className="mt-2 text-lg font-bold">
                {data.profile.chunithmRating}
              </p>
              <p className="text-xs text-[#7899A1]">Rating</p>
            </button>
          </div>

          <div className="mt-5 flex items-center justify-between">
            <h3 className="font-bold">
              {activeGame === "maimai"
                ? "maimai DX 成绩"
                : "CHUNITHM 成绩"}
            </h3>
            <span className="text-sm text-[#7899A1]">
              {currentCount} 条
            </span>
          </div>

          <div className="mt-3 space-y-3">
            {records.length === 0 ? (
              <div className="rounded-xl bg-[#F0FBFC] p-5 text-center text-sm text-[#7899A1]">
                暂无成绩记录。
              </div>
            ) : (
              records.map((record, index) => (
                <article
                  key={`${record.game}-${record.chartId ?? record.songId ?? record.songTitle}-${record.difficultyIndex}-${index}`}
                  className="rounded-xl border border-[#E4F3F4] p-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <p className="break-words font-bold">
                        {record.songTitle}
                      </p>
                      <p className="mt-1 text-sm text-[#7899A1]">
                        {record.difficulty} · 定数 {record.chartConstant}
                      </p>
                    </div>

                    <div className="text-right">
                      <p className="text-lg font-bold text-[#168FA5]">
                        {record.rating}
                      </p>
                      <p className="text-xs text-[#7899A1]">
                        Rating
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[#E4F3F4] pt-3">
                    <div>
                      <p className="text-xs text-[#7899A1]">
                        {activeGame === "maimai"
                          ? "DX Score"
                          : "Score"}
                      </p>
                      <p className="font-semibold">
                        {record.score.toLocaleString("en-US")}
                      </p>
                    </div>

                    {record.achievementRate !== undefined && (
                      <div>
                        <p className="text-xs text-[#7899A1]">
                          Achievement
                        </p>
                        <p className="font-semibold">
                          {record.achievementRate.toFixed(4)}%
                        </p>
                      </div>
                    )}

                    <div>
                      <p className="text-xs text-[#7899A1]">
                        Full Combo
                      </p>
                      <p className="font-semibold">
                        {record.comboStatus || "—"}
                      </p>
                    </div>

                    {record.syncStatus && (
                      <div>
                        <p className="text-xs text-[#7899A1]">
                          Sync
                        </p>
                        <p className="font-semibold">
                          {record.syncStatus}
                        </p>
                      </div>
                    )}
                  </div>
                </article>
              ))
            )}
          </div>
        </>
      )}
    </section>
  );
}
