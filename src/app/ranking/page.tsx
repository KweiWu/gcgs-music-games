
import Link from "next/link";
import { connection } from "next/server";

export const instant = false;

const games = [
  {
    id: "maimai",
    name: "maimai DX",
    description: "查看全校舞萌 DX 玩家 Rating 排名。",
    gameNumber: "GAME 01",
    href: "/ranking/maimai",
  },
  {
    id: "chunithm",
    name: "CHUNITHM",
    description: "查看全校中二节奏玩家 Rating 排名。",
    gameNumber: "GAME 02",
    href: "/ranking/chunithm",
  },
];

export default async function RankingPage() {
  await connection();

  return (
    <main className="min-h-screen bg-[var(--md-surface)] text-[var(--md-on-surface)]">
      <header className="sticky top-0 z-20 border-b border-[var(--md-outline-variant)]/40 bg-[var(--md-surface)]/85 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-2 font-black text-[var(--md-primary)]"
          >
            ♪ CAMPUS ARCADE
          </Link>

          <Link
            href="/"
            className="rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-semibold text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-secondary-container)] hover:text-[var(--md-on-secondary-container)]"
          >
            返回首页
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-12">
        <p className="text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
          CAMPUS LEADERBOARD
        </p>

        <h1 className="mt-2 text-4xl font-black text-[var(--md-on-surface)]">
          全校排行榜
        </h1>

        <p className="mt-2.5 text-[var(--md-on-surface-variant)]">
          查看全校玩家的成绩与 Rating 排名。
        </p>

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {games.map((game, idx) => (
            <Link
              key={game.id}
              href={game.href}
              className="group rounded-[28px] bg-[var(--md-surface-container-low)] p-8 transition duration-200 hover:-translate-y-0.5 hover:bg-[var(--md-surface-container)]"
            >
              <span
                className={`inline-block rounded-full px-3.5 py-1 text-xs font-bold tracking-wider ${
                  idx === 0
                    ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
                    : "bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]"
                }`}
              >
                {game.gameNumber} · GAME RANKING
              </span>

              <h2 className="mt-5 text-3xl font-black text-[var(--md-on-surface)]">
                {game.name}
              </h2>

              <p className="mt-3 text-sm text-[var(--md-on-surface-variant)]">
                {game.description}
              </p>

              <p className="mt-8 text-sm font-bold text-[var(--md-primary)]">
                查看排行榜 →
              </p>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
