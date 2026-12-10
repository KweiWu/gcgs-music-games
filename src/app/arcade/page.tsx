import Link from "next/link";
import ArcadePlayer from "@/components/arcade/arcade-player";

export default function ArcadePage() {
  return (
    <main className="min-h-screen bg-[var(--md-surface)] text-[var(--md-on-surface)] transition-colors duration-200">
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-[var(--md-outline-variant)]/40 bg-[var(--md-surface)]/85 px-6 py-4 backdrop-blur-md">
        <Link
          href="/"
          className="inline-flex items-center gap-2.5 text-sm font-bold tracking-widest text-[var(--md-primary)] transition hover:opacity-80"
        >
          <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-[var(--md-primary-container)] text-base text-[var(--md-on-primary-container)]">
            ♪
          </span>
          CAMPUS ARCADE
        </Link>

        <Link
          href="/"
          className="rounded-full bg-[var(--md-surface-container-high)] px-5 py-2 text-sm font-semibold text-[var(--md-on-surface)] transition hover:bg-[var(--md-secondary-container)] hover:text-[var(--md-on-secondary-container)]"
        >
          返回首页
        </Link>
      </header>

      <div className="mx-auto max-w-[1600px] px-4 py-6 md:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold tracking-[0.28em] text-[var(--md-primary)]">
              ARCADE SIMULATOR
            </p>

            <h1 className="mt-1.5 text-3xl font-black tracking-tight text-[var(--md-on-surface)] md:text-4xl">
              maimai DX Simulator
            </h1>

            <p className="mt-1.5 text-sm text-[var(--md-on-surface-variant)]">
              1:1 实体比例 · Tap / Each / Break / Hold / Slide / Touch
            </p>
          </div>

          <span className="rounded-full bg-[var(--md-tertiary-container)] px-4 py-2 text-xs font-bold tracking-wider text-[var(--md-on-tertiary-container)]">
            MAIMAI DX · MATERIAL YOU
          </span>
        </div>

        <ArcadePlayer />

        <p className="mt-6 text-center text-xs leading-6 text-[var(--md-on-surface-variant)]">
          支持键盘与触屏输入，以及本地导入 AstroDX / Simai 谱面（maidata.txt + track.mp3 + bg.jpg）。
        </p>
      </div>
    </main>
  );
}