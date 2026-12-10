
import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

type LeaderboardEntry = {
  id: string;
  display_name: string;
  song_title: string;
  difficulty: string;
  score: number;
  rating: number | null;
  achieved_on: string | null;
  avatar_url: string | null;
};

export default async function MaimaiRankingPage() {
  await connection();

  const supabase = await createClient();

  const { data: entries, error } = await supabase
    .from("leaderboard_entries")
    .select(
      "id, display_name, song_title, difficulty, score, rating, achieved_on, avatar_url"
    )
    .eq("game", "maimai_dx")
    .order("rating", { ascending: false })
    .order("score", { ascending: false })
    .limit(100);

  const ranking = (entries ?? []) as LeaderboardEntry[];

  return (
    <main className="min-h-screen bg-[var(--md-surface)] text-[var(--md-on-surface)]">
      <header className="sticky top-0 z-20 border-b border-[var(--md-outline-variant)]/40 bg-[var(--md-surface)]/85 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link href="/" className="font-black text-[var(--md-primary)]">
            🎮 CAMPUS ARCADE
          </Link>

          <Link
            href="/ranking"
            className="rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-semibold text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-secondary-container)]"
          >
            返回排行榜
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-10">
        <div className="rounded-[32px] bg-[var(--md-primary-container)]/55 p-8 md:p-12">
          <span className="inline-block rounded-full bg-[var(--md-surface-container-lowest)]/85 px-4 py-1.5 text-xs font-bold tracking-widest text-[var(--md-primary)]">
            GAME 01 · MAIMAI DX
          </span>

          <h1 className="mt-5 text-4xl font-black text-[var(--md-on-primary-container)] md:text-5xl">
            maimai DX
          </h1>

          <p className="mt-3 text-[var(--md-on-surface-variant)]">
            全校舞萌 DX 玩家 Rating 排名
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/ranking/chunithm"
              className="rounded-full bg-[var(--md-surface-container-lowest)] px-5 py-2.5 text-sm font-bold text-[var(--md-primary)] transition hover:brightness-95"
            >
              切换至 CHUNITHM →
            </Link>
          </div>
        </div>

        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
                CAMPUS LEADERBOARD
              </p>

              <h2 className="mt-1.5 text-2xl font-black text-[var(--md-on-surface)]">
                maimai DX 全校排名
              </h2>
            </div>

            <span className="rounded-full bg-[var(--md-secondary-container)] px-4 py-1.5 text-xs font-bold text-[var(--md-on-secondary-container)]">
              按 Rating 排序
            </span>
          </div>

          {error ? (
            <div className="mt-6 rounded-[28px] bg-[var(--md-error-container)] p-8 text-center font-medium text-[var(--md-on-error-container)]">
              读取排行榜失败：{error.message}
            </div>
          ) : (
            <div className="mt-6 overflow-hidden rounded-[28px] bg-[var(--md-surface-container-low)]">
              <div className="grid grid-cols-[70px_1fr_110px] bg-[var(--md-surface-container-high)] px-6 py-4 text-xs font-bold text-[var(--md-on-surface-variant)]">
                <span>排名</span>
                <span>玩家</span>
                <span className="text-right">Rating</span>
              </div>

              {ranking.length > 0 ? (
                ranking.map((entry, index) => (
                  <div
                    key={entry.id}
                    className="grid grid-cols-[70px_1fr_110px] items-center border-t border-[var(--md-outline-variant)]/35 bg-[var(--md-surface-container-lowest)] px-6 py-4 transition hover:bg-[var(--md-surface-container-low)]"
                  >
                    <span className="font-black text-[var(--md-primary)]">
                      {index + 1}
                    </span>

                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--md-primary-container)]">
                        {entry.avatar_url ? (
                          <img
                            src={entry.avatar_url}
                            alt={`${entry.display_name || "玩家"}的头像`}
                            className="block h-full w-full rounded-full object-cover"
                          />
                        ) : (
                          <span className="text-xl">🎮</span>
                        )}
                      </div>

                      <div className="min-w-0">
                        <p className="truncate font-bold text-[var(--md-on-surface)]">
                          {entry.display_name || "匿名玩家"}
                        </p>

                        <p className="mt-0.5 text-xs text-[var(--md-on-surface-variant)]">
                          {entry.song_title} · {entry.difficulty}
                        </p>
                      </div>
                    </div>

                    <span className="text-right font-black tabular-nums text-[var(--md-primary)]">
                      {entry.rating ?? 0}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-6 py-16 text-center">
                  <div className="text-5xl">🎯</div>

                  <h3 className="mt-5 font-bold text-[var(--md-on-surface)]">
                    暂无排行榜数据
                  </h3>

                  <p className="mt-2 text-sm text-[var(--md-on-surface-variant)]">
                    等待已完成学籍验证的玩家提交并通过审核的成绩。
                  </p>

                  <Link
                    href="/submit"
                    className="mt-6 inline-block rounded-full bg-[var(--md-primary)] px-6 py-3 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110"
                  >
                    提交我的成绩
                  </Link>
                </div>
              )}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
