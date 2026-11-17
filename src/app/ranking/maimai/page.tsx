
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
    <main className="min-h-screen bg-[#F2FBFC] text-[#244B59]">
      <header className="border-b border-[#DCEFF2] bg-white px-6 py-5">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link href="/" className="font-black text-[#168FA5]">
            🎮 CAMPUS ARCADE
          </Link>

          <Link
            href="/ranking"
            className="text-sm text-[#638792] hover:text-[#159EB3]"
          >
            返回排行榜
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-12">
        <div className="rounded-3xl bg-gradient-to-br from-[#DDF8FA] to-[#C9F1F5] p-8 md:p-12">
          <span className="rounded-full bg-white/70 px-4 py-2 text-xs font-bold tracking-widest text-[#1595A8]">
            GAME 01 · MAIMAI DX
          </span>

          <h1 className="mt-6 text-4xl font-black text-[#205969] md:text-5xl">
            maimai DX
          </h1>

          <p className="mt-4 text-[#638792]">
            全校舞萌 DX 玩家 Rating 排名
          </p>

          <div className="mt-8 flex flex-wrap gap-3">
            <Link
              href="/ranking/chunithm"
              className="rounded-xl bg-white px-5 py-3 text-sm font-bold text-[#25899A] hover:bg-[#F5FFFF]"
            >
              切换至 CHUNITHM →
            </Link>
          </div>
        </div>

        <section className="mt-10">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-[#19AFC3]">
                CAMPUS LEADERBOARD
              </p>

              <h2 className="mt-2 text-2xl font-black text-[#285968]">
                maimai DX 全校排名
              </h2>
            </div>

            <span className="rounded-full bg-[#DDF8FA] px-4 py-2 text-xs font-bold text-[#1595A8]">
              按 Rating 排序
            </span>
          </div>

          {error ? (
            <div className="mt-6 rounded-3xl bg-white p-8 text-center text-red-500">
              读取排行榜失败：{error.message}
            </div>
          ) : (
            <div className="mt-6 overflow-hidden rounded-3xl border border-[#DDEFF2] bg-white shadow-sm">
              <div className="grid grid-cols-[70px_1fr_110px] bg-[#EAF8FA] px-6 py-4 text-xs font-bold text-[#67919A]">
                <span>排名</span>
                <span>玩家</span>
                <span className="text-right">Rating</span>
              </div>

              {ranking.length > 0 ? (
                ranking.map((entry, index) => (
                  <div
                    key={entry.id}
                    className="grid grid-cols-[70px_1fr_110px] items-center border-t border-[#EAF3F4] px-6 py-4"
                  >
                    <span className="font-bold text-[#1595A8]">
                      {index + 1}
                    </span>

                    <div className="flex min-w-0 items-center gap-3">
                      <div className="flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#DDF8FA]">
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
                        <p className="truncate font-bold text-[#285968]">
                          {entry.display_name || "匿名玩家"}
                        </p>

                        <p className="mt-1 text-xs text-[#7899A1]">
                          {entry.song_title} · {entry.difficulty}
                        </p>
                      </div>
                    </div>

                    <span className="text-right font-black tabular-nums text-[#1595A8]">
                      {entry.rating ?? 0}
                    </span>
                  </div>
                ))
              ) : (
                <div className="px-6 py-16 text-center">
                  <div className="text-5xl">🎯</div>

                  <h3 className="mt-5 font-bold text-[#477783]">
                    暂无排行榜数据
                  </h3>

                  <p className="mt-2 text-sm text-[#9AB3B9]">
                    等待已完成学籍验证的玩家提交并通过审核的成绩。
                  </p>

                  <Link
                    href="/submit"
                    className="mt-6 inline-block rounded-xl bg-[#19BCD0] px-6 py-3 text-sm font-bold text-white hover:bg-[#109DB5]"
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
