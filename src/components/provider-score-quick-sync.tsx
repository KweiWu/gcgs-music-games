"use client";

import Link from "next/link";
import { useState } from "react";

type ProviderScoreQuickSyncProps = {
  waterfishConnected: boolean;
  lxnsConnected: boolean;
};

type ProviderOption = "waterfish" | "lxns";
type GameOption = "maimai" | "chunithm";

export default function ProviderScoreQuickSync({
  waterfishConnected,
  lxnsConnected,
}: ProviderScoreQuickSyncProps) {
  const defaultProvider: ProviderOption = waterfishConnected
    ? "waterfish"
    : "lxns";
  const [provider, setProvider] = useState<ProviderOption>(defaultProvider);
  const [game, setGame] = useState<GameOption>("maimai");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  const hasAnyProvider = waterfishConnected || lxnsConnected;

  async function handleQuickSync() {
    setLoading(true);
    setNotice(null);

    try {
      const response = await fetch("/api/scores/sync-from-provider", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider,
          game,
          useBest: true,
        }),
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
          result?.error || `上传查分器成绩失败（HTTP ${response.status}）。`
        );
      }

      setNotice({
        tone: "success",
        text: result.message || "查分器成绩已同步上传到全校排行榜！",
      });
    } catch (err) {
      setNotice({
        tone: "error",
        text: err instanceof Error ? err.message : "上传失败，请稍后重试。",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="mb-8 rounded-[24px] border border-[var(--md-outline-variant)]/50 bg-[var(--md-surface-container-lowest)] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
            PROBER QUICK SYNC
          </p>
          <h2 className="mt-1 text-lg font-black text-[var(--md-on-surface)]">
            从查分器一键上传成绩（免截图审核）
          </h2>
        </div>

        <Link
          href="/profile"
          className="text-xs font-bold text-[var(--md-primary)] hover:underline"
        >
          {hasAnyProvider ? "去个人资料页自选单曲 →" : "前往绑定查分器 →"}
        </Link>
      </div>

      <p className="mt-2 text-xs leading-5 text-[var(--md-on-surface-variant)]">
        服务端将通过你的 OAuth 授权实时拉取水鱼或落雪的最新玩家 Rating 与最高单曲成绩，核验后直接进入排行榜。
      </p>

      {!hasAnyProvider ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[var(--md-surface-container-low)] p-4">
          <p className="text-sm text-[var(--md-on-surface-variant)]">
            你尚未绑定水鱼或落雪查分器，绑定后即可一键上传成绩。
          </p>
          <Link
            href="/profile"
            className="rounded-full bg-[var(--md-primary)] px-4 py-2 text-xs font-bold text-[var(--md-on-primary)] transition hover:brightness-110"
          >
            去绑定查分器
          </Link>
        </div>
      ) : (
        <div className="mt-4 space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="mb-1.5 block text-xs font-bold text-[var(--md-on-surface-variant)]">
                查分器来源
              </label>
              <select
                value={provider}
                onChange={(e) => setProvider(e.target.value as ProviderOption)}
                className="w-full rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] px-3.5 py-2.5 text-sm text-[var(--md-on-surface)] outline-none focus:border-[var(--md-primary)]"
              >
                {waterfishConnected && (
                  <option value="waterfish">水鱼查分器（Diving-Fish）</option>
                )}
                {lxnsConnected && (
                  <option value="lxns">落雪查分器（LXNS）</option>
                )}
              </select>
            </div>

            <div>
              <label className="mb-1.5 block text-xs font-bold text-[var(--md-on-surface-variant)]">
                选择游戏
              </label>
              <select
                value={game}
                onChange={(e) => setGame(e.target.value as GameOption)}
                className="w-full rounded-xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] px-3.5 py-2.5 text-sm text-[var(--md-on-surface)] outline-none focus:border-[var(--md-primary)]"
              >
                <option value="maimai">maimai DX</option>
                <option value="chunithm">CHUNITHM</option>
              </select>
            </div>
          </div>

          {notice && (
            <div
              className={`rounded-2xl p-3.5 text-sm font-medium ${
                notice.tone === "success"
                  ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
                  : "bg-[var(--md-error-container)] text-[var(--md-on-error-container)]"
              }`}
            >
              {notice.text}
            </div>
          )}

          <button
            type="button"
            onClick={handleQuickSync}
            disabled={loading}
            className="w-full rounded-full bg-[var(--md-primary)] px-5 py-3 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
          >
            {loading ? "正在从查分器核验并上传..." : "一键上传查分器最佳成绩"}
          </button>
        </div>
      )}
    </section>
  );
}
