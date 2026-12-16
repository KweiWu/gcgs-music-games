"use client";

import { useState } from "react";

type WaterfishRecord = {
  game: "maimai" | "chunithm";
  songTitle: string;
  difficulty: string;
  difficultyIndex: number;
  level: string;
  chartType?: string;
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
  warnings?: {
    maimai?: string;
    chunithm?: string;
  };
  records: WaterfishRecord[];
  error?: string;
  code?: string;
};

type GameTab = "maimai" | "chunithm";

const PAGE_SIZE = 50;

export default function WaterfishRecordsPreview() {
  const [data, setData] = useState<RecordsResponse | null>(null);
  const [activeGame, setActiveGame] = useState<GameTab>("maimai");
  const [searchQuery, setSearchQuery] = useState("");
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [uploadingKey, setUploadingKey] = useState<string | null>(null);
  const [uploadedKeys, setUploadedKeys] = useState<Record<string, boolean>>({});
  const [uploadNotice, setUploadNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  function getRecordKey(record: WaterfishRecord): string {
    return `${record.game}-${record.chartId ?? record.songId ?? record.songTitle}-${record.difficultyIndex}-${record.chartType ?? ""}`;
  }

  async function uploadRecord(record?: WaterfishRecord) {
    const key = record ? getRecordKey(record) : `best-${activeGame}`;
    setUploadingKey(key);
    setUploadNotice(null);

    try {
      const payload = record
        ? {
            provider: "waterfish",
            game: record.game,
            songId: record.songId,
            chartId: record.chartId,
            songTitle: record.songTitle,
            difficultyIndex: record.difficultyIndex,
            chartType: record.chartType,
          }
        : {
            provider: "waterfish",
            game: activeGame,
            useBest: true,
          };

      const response = await fetch("/api/scores/sync-from-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? ((await response.json()) as {
            success?: boolean;
            message?: string;
            error?: string;
          })
        : null;

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.error || `上传成绩失败（HTTP ${response.status}）。`
        );
      }

      setUploadedKeys((prev) => ({ ...prev, [key]: true }));
      setUploadNotice({
        tone: "success",
        text: result.message || "成绩已成功上传到全校排行榜！",
      });
    } catch (err) {
      setUploadNotice({
        tone: "error",
        text: err instanceof Error ? err.message : "上传失败，请稍后重试。",
      });
    } finally {
      setUploadingKey(null);
    }
  }

  async function loadRecords() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/waterfish/records", {
        method: "GET",
        cache: "no-store",
      });

      const contentType = response.headers.get("content-type") || "";
      let result: RecordsResponse | null = null;
      if (contentType.includes("application/json")) {
        try {
          result = (await response.json()) as RecordsResponse;
        } catch {
          result = null;
        }
      }

      if (!response.ok || !result?.success) {
        throw new Error(
          result?.error || `读取水鱼成绩失败（HTTP ${response.status}）。`
        );
      }

      setData(result);
      setVisibleCount(PAGE_SIZE);
      if (result.counts.maimai === 0 && result.counts.chunithm > 0) {
        setActiveGame("chunithm");
      }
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

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const records =
    data?.records.filter((record) => {
      if (record.game !== activeGame) return false;
      if (!normalizedQuery) return true;
      return (
        record.songTitle.toLowerCase().includes(normalizedQuery) ||
        record.difficulty.toLowerCase().includes(normalizedQuery) ||
        record.level.toLowerCase().includes(normalizedQuery) ||
        String(record.chartConstant).includes(normalizedQuery)
      );
    }) ?? [];

  const visibleRecords = records.slice(0, visibleCount);
  const remainingCount = Math.max(0, records.length - visibleRecords.length);

  const currentCount =
    activeGame === "maimai"
      ? data?.counts.maimai ?? 0
      : data?.counts.chunithm ?? 0;

  const activeWarning =
    activeGame === "maimai"
      ? data?.warnings?.maimai
      : data?.warnings?.chunithm;

  return (
    <section className="mt-6 rounded-[24px] bg-[var(--md-surface-container-lowest)] p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
            WATERFISH RECORDS
          </p>
          <h2 className="mt-1 text-xl font-black text-[var(--md-on-surface)]">
            水鱼成绩预览
          </h2>
        </div>

        <button
          type="button"
          onClick={loadRecords}
          disabled={loading}
          className="rounded-full bg-[var(--md-primary)] px-5 py-2.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
        >
          {loading
            ? "正在读取..."
            : data
              ? "刷新成绩"
              : "读取我的成绩"}
        </button>
      </div>

      <p className="mt-2 text-sm text-[var(--md-on-surface-variant)]">
        从已绑定的水鱼账号读取成绩（按单曲 Rating 降序展示）。点击「上传到排行榜」可由服务端核验后直接同步上榜，无需截图审核。
      </p>

      {uploadNotice && (
        <div
          className={`mt-4 rounded-2xl p-4 text-sm font-medium ${
            uploadNotice.tone === "success"
              ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
              : "bg-[var(--md-error-container)] text-[var(--md-on-error-container)]"
          }`}
        >
          {uploadNotice.text}
        </div>
      )}

      {error && (
        <div className="mt-4 rounded-2xl bg-[var(--md-error-container)] p-4 text-sm text-[var(--md-on-error-container)]">
          {error}
        </div>
      )}

      {data && (
        <>
          <div className="mt-5 rounded-2xl bg-[var(--md-surface-container-high)] p-4">
            <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
              水鱼账号
            </p>
            <p className="mt-1 font-bold text-[var(--md-on-surface)]">
              {data.profile.nickname || data.profile.username || "已绑定用户"}
            </p>
            <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
              共读取 {data.counts.total} 条成绩
            </p>
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3">
            <button
              type="button"
              onClick={() => {
                setActiveGame("maimai");
                setVisibleCount(PAGE_SIZE);
              }}
              className={`rounded-2xl border p-3.5 text-left transition ${
                activeGame === "maimai"
                  ? "border-[var(--md-primary)] bg-[var(--md-primary-container)]/50"
                  : "border-[var(--md-outline-variant)]/50 bg-[var(--md-surface-container-low)]"
              }`}
            >
              <p className="text-sm font-bold text-[var(--md-on-surface)]">
                maimai DX
              </p>
              <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                {data.counts.maimai} 条成绩
              </p>
              <p className="mt-2 text-lg font-black text-[var(--md-primary)]">
                {data.profile.maimaiRating}
              </p>
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                Rating
              </p>
            </button>

            <button
              type="button"
              onClick={() => {
                setActiveGame("chunithm");
                setVisibleCount(PAGE_SIZE);
              }}
              className={`rounded-2xl border p-3.5 text-left transition ${
                activeGame === "chunithm"
                  ? "border-[var(--md-tertiary)] bg-[var(--md-tertiary-container)]/60"
                  : "border-[var(--md-outline-variant)]/50 bg-[var(--md-surface-container-low)]"
              }`}
            >
              <p className="text-sm font-bold text-[var(--md-on-surface)]">
                CHUNITHM
              </p>
              <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                {data.counts.chunithm} 条成绩
              </p>
              <p className="mt-2 text-lg font-black text-[var(--md-tertiary)]">
                {data.profile.chunithmRating.toFixed(2)}
              </p>
              <p className="text-xs text-[var(--md-on-surface-variant)]">
                Rating
              </p>
            </button>
          </div>

          {activeWarning && (
            <div className="mt-4 rounded-2xl bg-[var(--md-secondary-container)]/70 px-4 py-3 text-xs font-medium text-[var(--md-on-secondary-container)]">
              提示：{activeWarning}
            </div>
          )}

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="font-bold text-[var(--md-on-surface)]">
                {activeGame === "maimai"
                  ? "maimai DX 成绩"
                  : "CHUNITHM 成绩"}
              </h3>
              {currentCount > 0 && (
                <button
                  type="button"
                  onClick={() => uploadRecord()}
                  disabled={uploadingKey !== null}
                  className="rounded-full bg-[var(--md-primary-container)] px-3.5 py-1.5 text-xs font-bold text-[var(--md-on-primary-container)] transition hover:brightness-95 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {uploadingKey === `best-${activeGame}`
                    ? "上传中..."
                    : "一键上传最佳成绩"}
                </button>
              )}
            </div>

            <div className="flex items-center gap-3">
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => {
                  setSearchQuery(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="筛选曲名、难度或定数..."
                className="w-44 rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] px-3.5 py-1.5 text-xs text-[var(--md-on-surface)] outline-none placeholder:text-[var(--md-on-surface-variant)] focus:border-[var(--md-primary)] sm:w-56"
              />
              <span className="text-sm text-[var(--md-on-surface-variant)]">
                {normalizedQuery
                  ? `${records.length} / ${currentCount} 条`
                  : `${currentCount} 条`}
              </span>
            </div>
          </div>

          <div className="mt-3 max-h-[540px] space-y-3 overflow-y-auto pr-1">
            {records.length === 0 ? (
              <div className="rounded-2xl bg-[var(--md-surface-container-high)] p-5 text-center text-sm text-[var(--md-on-surface-variant)]">
                {normalizedQuery ? "没有匹配的曲目记录。" : "暂无成绩记录。"}
              </div>
            ) : (
              <>
                {visibleRecords.map((record, index) => (
                  <article
                    key={`${record.game}-${record.chartId ?? record.songId ?? record.songTitle}-${record.difficultyIndex}-${index}`}
                    className="rounded-2xl border border-[var(--md-outline-variant)]/40 bg-[var(--md-surface-container-low)] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0 flex-1">
                        <p className="break-words font-bold text-[var(--md-on-surface)]">
                          {record.songTitle}
                        </p>
                        <p className="mt-1 text-sm text-[var(--md-on-surface-variant)]">
                          {record.difficulty}
                          {record.chartType ? ` · ${record.chartType}` : ""} · Lv.
                          {record.level} · 定数 {record.chartConstant}
                        </p>
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="button"
                          onClick={() => uploadRecord(record)}
                          disabled={uploadingKey !== null}
                          className="rounded-full border border-[var(--md-primary)]/40 bg-[var(--md-primary-container)]/40 px-3 py-1.5 text-xs font-bold text-[var(--md-primary)] transition hover:bg-[var(--md-primary)] hover:text-[var(--md-on-primary)] disabled:cursor-not-allowed disabled:opacity-60"
                        >
                          {uploadingKey === getRecordKey(record)
                            ? "上传中..."
                            : uploadedKeys[getRecordKey(record)]
                              ? "已上传 ✓"
                              : "上传到排行榜"}
                        </button>
                        <div className="text-right">
                          <p className="text-lg font-black text-[var(--md-primary)]">
                            {record.game === "chunithm"
                              ? record.rating.toFixed(2)
                              : record.rating}
                          </p>
                          <p className="text-xs text-[var(--md-on-surface-variant)]">
                            Rating
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-3 grid grid-cols-2 gap-3 border-t border-[var(--md-outline-variant)]/35 pt-3 sm:grid-cols-4">
                      <div>
                        <p className="text-xs text-[var(--md-on-surface-variant)]">
                          {activeGame === "maimai" ? "DX Score" : "Score"}
                        </p>
                        <p className="font-semibold text-[var(--md-on-surface)]">
                          {record.score.toLocaleString("en-US")}
                        </p>
                      </div>

                      {record.achievementRate !== undefined && (
                        <div>
                          <p className="text-xs text-[var(--md-on-surface-variant)]">
                            Achievement
                          </p>
                          <p className="font-semibold text-[var(--md-on-surface)]">
                            {record.achievementRate.toFixed(4)}%
                          </p>
                        </div>
                      )}

                      <div>
                        <p className="text-xs text-[var(--md-on-surface-variant)]">
                          Full Combo
                        </p>
                        <p className="font-semibold text-[var(--md-on-surface)]">
                          {record.comboStatus || "—"}
                        </p>
                      </div>

                      {record.syncStatus && (
                        <div>
                          <p className="text-xs text-[var(--md-on-surface-variant)]">
                            Sync
                          </p>
                          <p className="font-semibold text-[var(--md-on-surface)]">
                            {record.syncStatus}
                          </p>
                        </div>
                      )}
                    </div>
                  </article>
                ))}

                {remainingCount > 0 && (
                  <div className="pt-2 text-center">
                    <button
                      type="button"
                      onClick={() => setVisibleCount((prev) => prev + PAGE_SIZE)}
                      className="rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] px-5 py-2 text-xs font-bold text-[var(--md-on-surface)] transition hover:border-[var(--md-primary)] hover:text-[var(--md-primary)]"
                    >
                      加载更多（剩余 {remainingCount} 条）
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </>
      )}
    </section>
  );
}
