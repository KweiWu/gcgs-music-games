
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
      )?.updated_at ?? "0"}`;
    }
  }

  return (
    <main className="min-h-screen bg-[var(--md-surface)] text-[var(--md-on-surface)]">
      {/* Material You Top App Bar */}
      <header className="sticky top-0 z-30 border-b border-[var(--md-outline-variant)]/40 bg-[var(--md-surface)]/85 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-6 py-3.5">
          <Link href="/" className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-xl font-bold text-[var(--md-on-primary-container)]">
              ♪
            </div>

            <div>
              <p className="font-bold tracking-wide text-[var(--md-on-surface)]">
                CAMPUS ARCADE
              </p>

              <p className="text-xs font-medium text-[var(--md-on-surface-variant)]">
                RHYTHM GAME RANKING
              </p>
            </div>
          </Link>

          <nav className="hidden items-center gap-1.5 text-sm font-medium md:flex">
            <Link
              href="/"
              className="rounded-full bg-[var(--md-secondary-container)] px-4 py-2 font-semibold text-[var(--md-on-secondary-container)] transition"
            >
              首页
            </Link>

            <Link
              href="/verification"
              className="rounded-full px-4 py-2 text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]"
            >
              学籍认证
            </Link>

            <Link
              href="/ranking"
              className="rounded-full px-4 py-2 text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]"
            >
              排行榜
            </Link>

            <Link
              href="/arcade"
              className="rounded-full px-4 py-2 text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]"
            >
              Arcade 模拟器
            </Link>

            <Link
              href="/submit"
              className="rounded-full px-4 py-2 text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)] hover:text-[var(--md-on-surface)]"
            >
              提交成绩
            </Link>
          </nav>

          <AuthButton
            user={user}
            displayName={displayName}
            avatarUrl={avatarUrl}
          />
        </div>

        {/* Mobile Navigation Strip */}
        <nav className="mx-auto flex max-w-6xl items-center gap-1.5 overflow-x-auto border-t border-[var(--md-outline-variant)]/25 px-4 py-2 text-xs font-semibold md:hidden">
          <Link
            href="/"
            className="shrink-0 rounded-full bg-[var(--md-secondary-container)] px-3.5 py-1.5 text-[var(--md-on-secondary-container)]"
          >
            首页
          </Link>
          <Link
            href="/ranking"
            className="shrink-0 rounded-full px-3.5 py-1.5 text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)]"
          >
            排行榜
          </Link>
          <Link
            href="/submit"
            className="shrink-0 rounded-full px-3.5 py-1.5 text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)]"
          >
            提交成绩
          </Link>
          <Link
            href="/verification"
            className="shrink-0 rounded-full px-3.5 py-1.5 text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)]"
          >
            学籍认证
          </Link>
          <Link
            href="/arcade"
            className="shrink-0 rounded-full px-3.5 py-1.5 text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)]"
          >
            Arcade 模拟器
          </Link>
        </nav>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-8 md:py-12">
        {/* Material You Expressive Hero Container */}
        <section className="relative overflow-hidden rounded-[32px] bg-[var(--md-primary-container)]/55 px-8 py-12 md:px-14 md:py-16">
          <div className="pointer-events-none absolute -right-16 -top-20 h-72 w-72 rounded-full bg-[var(--md-primary-container)] blur-3xl" />
          <div className="pointer-events-none absolute -bottom-24 right-1/4 h-64 w-64 rounded-full bg-[var(--md-tertiary-container)]/80 blur-3xl" />

          <div className="relative max-w-2xl">
            <span className="inline-flex items-center gap-2 rounded-full bg-[var(--md-surface-container-lowest)]/85 px-4 py-1.5 text-xs font-bold tracking-widest text-[var(--md-primary)]">
              CAMPUS RHYTHM GAME COMMUNITY
            </span>

            <h1 className="mt-6 text-4xl font-black leading-[1.12] tracking-tight text-[var(--md-on-primary-container)] md:text-6xl">
              全校音游排名
              <span className="mt-2 block text-[var(--md-primary)]">
                Find Your Rhythm.
              </span>
            </h1>

            <p className="mt-5 max-w-lg text-base leading-7 text-[var(--md-on-surface-variant)]">
              记录你的每一次进步，与全校玩家同台竞技。
              挑战更高 Rating，找到属于你的节奏。
            </p>

            <div className="mt-8 flex flex-wrap gap-3">
              <Link
                href="/ranking"
                className="rounded-full bg-[var(--md-primary)] px-7 py-3.5 text-sm font-bold text-[var(--md-on-primary)] shadow-sm transition hover:brightness-110"
              >
                查看排行榜 →
              </Link>

              <Link
                href="/arcade"
                className="rounded-full bg-[var(--md-tertiary-container)] px-7 py-3.5 text-sm font-bold text-[var(--md-on-tertiary-container)] transition hover:brightness-95"
              >
                打开 Arcade 模拟器
              </Link>

              {user ? (
                <Link
                  href="/submit"
                  className="rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)]/85 px-7 py-3.5 text-sm font-bold text-[var(--md-primary)] transition hover:bg-[var(--md-surface-container-lowest)]"
                >
                  上传成绩
                </Link>
              ) : (
                <Link
                  href="/register"
                  className="rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)]/85 px-7 py-3.5 text-sm font-bold text-[var(--md-primary)] transition hover:bg-[var(--md-surface-container-lowest)]"
                >
                  加入排名
                </Link>
              )}
            </div>
          </div>

          <div className="relative mt-10 flex justify-end md:absolute md:bottom-10 md:right-12 md:mt-0">
            <div className="flex h-28 w-28 items-center justify-center rounded-[32px] bg-[var(--md-surface-container-lowest)]/80 text-6xl text-[var(--md-primary)] shadow-sm backdrop-blur md:h-36 md:w-36 md:text-7xl">
              ♪
            </div>
          </div>
        </section>

        {/* M3 Game Cards */}
        <section className="mt-12">
          <div className="mb-6 flex items-end justify-between">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
                SELECT YOUR GAME
              </p>

              <h2 className="mt-1.5 text-2xl font-black text-[var(--md-on-surface)]">
                选择游戏
              </h2>
            </div>

            <span className="rounded-full bg-[var(--md-surface-container-high)] px-3.5 py-1 text-xs font-semibold text-[var(--md-on-surface-variant)]">
              目前支持 2 款游戏
            </span>
          </div>

          <div className="grid gap-5 md:grid-cols-2">
            {games.map((game, idx) => (
              <Link
                key={game.id}
                href={game.href}
                className="group rounded-[28px] bg-[var(--md-surface-container-low)] p-7 transition duration-200 hover:-translate-y-0.5 hover:bg-[var(--md-surface-container)]"
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`rounded-full px-3.5 py-1 text-xs font-bold tracking-wider ${
                      idx === 0
                        ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
                        : "bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]"
                    }`}
                  >
                    GAME {game.gameNumber}
                  </span>

                  <span className="flex h-10 w-10 items-center justify-center rounded-full bg-[var(--md-surface-container-lowest)] text-lg text-[var(--md-primary)] transition group-hover:translate-x-1">
                    →
                  </span>
                </div>

                <div className="mt-7">
                  <h3 className="text-3xl font-black text-[var(--md-on-surface)]">
                    {game.displayName}
                  </h3>

                  <p className="mt-1.5 text-sm text-[var(--md-on-surface-variant)]">
                    {game.description}
                  </p>
                </div>

                <div className="mt-7 flex items-center justify-between border-t border-[var(--md-outline-variant)]/40 pt-5">
                  <span className="text-sm font-semibold text-[var(--md-primary)]">
                    查看全校排名
                  </span>

                  <span className="text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                    RANKING →
                  </span>
                </div>
              </Link>
            ))}
          </div>
        </section>

        {/* M3 Leaderboard Surface Card */}
        <section className="mt-12 rounded-[28px] bg-[var(--md-surface-container-low)] p-7 md:p-9">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
                CAMPUS LEADERBOARD
              </p>

              <h2 className="mt-1.5 text-2xl font-black text-[var(--md-on-surface)]">
                全校排行榜
              </h2>

              <p className="mt-1.5 text-sm text-[var(--md-on-surface-variant)]">
                发现校园里的节奏高手
              </p>
            </div>

            <Link
              href="/ranking"
              className="rounded-full bg-[var(--md-secondary-container)] px-5 py-2.5 text-sm font-bold text-[var(--md-on-secondary-container)] transition hover:brightness-95"
            >
              查看全部 →
            </Link>
          </div>

          <div className="mt-7 rounded-[24px] bg-[var(--md-surface-container-lowest)] px-6 py-10 text-center">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-[var(--md-primary-container)] text-2xl">
              🎵
            </div>

            <p className="mt-4 font-bold text-[var(--md-on-surface)]">
              排行榜持续更新中
            </p>

            <p className="mt-1.5 text-sm text-[var(--md-on-surface-variant)]">
              绑定水鱼 / 落雪查分器一键同步，或手动提交成绩截图，立即参与全校排名
            </p>
          </div>
        </section>

        <footer className="py-12 text-center">
          <p className="font-bold tracking-widest text-[var(--md-primary)]">
            CAMPUS ARCADE
          </p>

          <p className="mt-1.5 text-xs text-[var(--md-on-surface-variant)]">
            PLAY YOUR BEST · FIND YOUR RHYTHM
          </p>
        </footer>
      </div>
    </main>
  );
}
