
import Link from "next/link";
import { connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import AuthButton from "@/components/auth-button";

export const instant = false;

const games = [
  {
    id: "maimai",
    displayName: "maimai DX",
    gameNumber: "01",
    description: "舞萌 DX · MAIMAI DX",
    href: "/ranking/maimai",
  },
  {
    id: "chunithm",
    displayName: "CHUNITHM",
    gameNumber: "02",
    description: "中二节奏 · CHUNITHM",
    href: "/ranking/chunithm",
  },
];

export default async function Home() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  let displayName: string | null = null;
  let avatarUrl: string | null = null;

  if (user) {
    const { data: profile } = await supabase
      .from("profiles")
      .select("display_name")
      .eq("user_id", user.id)
      .maybeSingle();

    displayName = profile?.display_name ?? null;

    const { data: avatarFiles } = await supabase.storage
      .from("avatars")
      .list(user.id, {
        search: "avatar.webp",
      });

    const avatarExists = avatarFiles?.some(
      (file) => file.name === "avatar.webp"
    );

    if (avatarExists) {
      const { data } = supabase.storage
        .from("avatars")
        .getPublicUrl(`${user.id}/avatar.webp`);

      avatarUrl = `${data.publicUrl}?t=${avatarFiles?.find(
        (file) => file.name === "avatar.webp"
      )?.updated_at ?? Date.now()}`;
    }
  }

  return (
    <main className="min-h-screen bg-[#F2FBFC] text-[#244B59]">
      <header className="border-b border-[#DCEFF2] bg-white/85">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-4">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-[#19BCD0] text-xl text-white">
              ♪
            </div>

            <div>
              <p className="font-bold tracking-wide text-[#176F80]">
                CAMPUS ARCADE
              </p>

              <p className="text-xs text-[#8AAAB2]">
                RHYTHM GAME RANKING
              </p>
            </div>
          </Link>

          <nav className="hidden items-center gap-8 text-sm font-medium md:flex">
            <Link href="/" className="text-[#159EB3]">
              首页
            </Link>

            <Link href="/verification" className="hover:text-[#159EB3]">
              学籍认证
            </Link>

            <Link href="/ranking" className="hover:text-[#159EB3]">
              排行榜
            </Link>
             <Link href="/arcade" className="hover:text-[#159EB3]">
              Arcade 模拟器
            </Link>
            <Link href="/submit" className="hover:text-[#159EB3]">
              提交成绩
            </Link>
          </nav>

          <AuthButton
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
          />
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-10">
        <section className="relative overflow-hidden rounded-[2rem] bg-gradient-to-br from-[#DDF8FA] via-[#EAFBFC] to-[#C9F1F5] px-8 py-14 md:px-14 md:py-20">
          <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-white/50 blur-3xl" />

          <div className="pointer-events-none absolute -bottom-24 right-1/4 h-64 w-64 rounded-full bg-[#70DCE8]/30 blur-3xl" />

          <div className="relative max-w-2xl">
            <span className="inline-block rounded-full border border-[#9DDFE6] bg-white/70 px-4 py-1.5 text-xs font-bold tracking-widest text-[#1595A8]">
              CAMPUS RHYTHM GAME COMMUNITY
            </span>

            <h1 className="mt-7 text-4xl font-black leading-tight tracking-tight text-[#205969] md:text-6xl">
              全校音游排名

              <span className="mt-2 block text-[#19B4CA]">
                Find Your Rhythm.
              </span>
            </h1>

            <p className="mt-6 max-w-lg text-base leading-8 text-[#638792]">
              记录你的每一次进步，与全校玩家同台竞技。
              挑战更高 Rating，找到属于你的节奏。
            </p>

            <div className="mt-9 flex flex-wrap gap-3">
              <Link
                href="/ranking"
                className="rounded-xl bg-[#19BCD0] px-7 py-3.5 font-bold text-white shadow-lg shadow-[#19BCD0]/20 transition hover:-translate-y-0.5 hover:bg-[#109DB5]"
              >
                查看排行榜 →
              </Link>

              {!user && (
                <Link
                  href="/register"
                  className="rounded-xl border border-white bg-white/80 px-7 py-3.5 font-bold text-[#25899A] transition hover:bg-white"
                >
                  加入排名
                </Link>
              )}
            </div>
          </div>

          <div className="relative mt-12 flex justify-end md:absolute md:bottom-10 md:right-12 md:mt-0">
            <div className="flex h-28 w-28 rotate-6 items-center justify-center rounded-[2rem] border border-white/80 bg-white/50 text-6xl shadow-xl shadow-[#51BFCB]/10 backdrop-blur md:h-40 md:w-40 md:text-8xl">
              ♪
            </div>
          </div>
        </section>

        <section className="mt-14">
          <div className="mb-6 flex items-end justify-between">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-[#1BB0C3]">
                SELECT YOUR GAME
              </p>

              <h2 className="mt-2 text-2xl font-black text-[#285968]">
                选择游戏
              </h2>
            </div>

            <span className="text-sm text-[#8AAAB2]">
              目前支持 2 款游戏
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {games.map((game) => (
              <Link
                key={game.id}
                href={game.href}
                className="group rounded-3xl border border-[#DDEFF2] bg-white p-7 shadow-sm transition hover:-translate-y-1 hover:border-[#8BDCE5] hover:shadow-xl hover:shadow-[#68C9D5]/10"
              >
                <div className="flex items-center justify-between">
                  <span className="rounded-full bg-[#EAF9FA] px-3 py-1 text-xs font-bold tracking-wider text-[#159CAF]">
                    GAME {game.gameNumber}
                  </span>

                  <span className="text-2xl text-[#8BDCE5] transition group-hover:translate-x-1">
                    →
                  </span>
                </div>

                <div className="mt-8">
                  <h3 className="text-3xl font-black text-[#285968]">
                    {game.displayName}
                  </h3>

                  <p className="mt-2 text-sm text-[#91ADB4]">
                    {game.description}
                  </p>
                </div>

                <div className="mt-8 flex items-center justify-between border-t border-[#EDF5F6] pt-5">
                  <span className="text-sm font-semibold text-[#169DB0]">
                    查看全校排名
                  </span>

                  <span className="text-xs text-[#A0B8BE]">
                    RANKING →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        <section className="mt-14 rounded-3xl border border-[#DDEFF2] bg-white p-7 shadow-sm md:p-9">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-[#1BB0C3]">
                CAMPUS LEADERBOARD
              </p>

              <h2 className="mt-2 text-2xl font-black text-[#285968]">
                全校排行榜
              </h2>

              <p className="mt-2 text-sm text-[#91ADB4]">
                发现校园里的节奏高手
              </p>
            </div>

            <Link
              href="/ranking"
              className="rounded-full bg-[#E7F9FA] px-5 py-2.5 text-sm font-bold text-[#159CAF] hover:bg-[#D5F3F6]"
            >
              查看全部 →
            </Link>
          </div>

          <div className="mt-8 rounded-2xl bg-[#F4FAFB] px-6 py-10 text-center">
            <div className="text-4xl">🎵</div>

            <p className="mt-4 font-bold text-[#477783]">
              排行榜即将开放
            </p>

            <p className="mt-2 text-sm text-[#9AB3B9]">
              等待玩家加入并提交成绩
            </p>
          </div>
        </section>

        <footer className="py-12 text-center">
          <p className="font-bold tracking-widest text-[#69AEB9]">
            CAMPUS ARCADE
          </p>

          <p className="mt-2 text-xs text-[#A2BBC0]">
            PLAY YOUR BEST · FIND YOUR RHYTHM
          </p>
        </footer>
      </div>
    </main>
  );
}
