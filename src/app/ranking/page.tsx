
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
    <main className="min-h-screen bg-[#F2FBFC] text-[#244B59]">
      <header className="border-b border-[#DCEFF2] bg-white px-6 py-5">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link href="/" className="font-black text-[#168FA5]">
            ♪ CAMPUS ARCADE
          </Link>

          <Link
            href="/"
            className="text-sm text-[#638792] hover:text-[#159EB3]"
          >
            返回首页
          </Link>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-12">
        <p className="text-xs font-bold tracking-[0.2em] text-[#19AFC3]">
          CAMPUS LEADERBOARD
        </p>

        <h1 className="mt-3 text-4xl font-black text-[#285968]">
          全校排行榜
        </h1>

        <p className="mt-3 text-[#7899A2]">
          查看全校玩家的成绩与 Rating 排名。
        </p>

        <div className="mt-10 grid gap-5 md:grid-cols-2">
          {games.map((game) => (
            <Link
              key={game.id}
              href={game.href}
              className="rounded-3xl border border-[#DDEFF2] bg-white p-8 shadow-sm transition hover:-translate-y-1 hover:shadow-lg"
            >
              <p className="text-sm font-bold text-[#19AFC3]">
                {game.gameNumber} · GAME RANKING
              </p>

              <h2 className="mt-4 text-3xl font-black text-[#285968]">
                {game.name}
              </h2>

              <p className="mt-4 text-sm text-[#7899A2]">
                {game.description}
              </p>

              <p className="mt-8 text-sm font-bold text-[#1595A8]">
                查看排行榜 →
              </p>
            </Link>
          ))}
        </div>
      </div>
    </main>
  );
}
