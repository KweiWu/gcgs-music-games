import Link from "next/link";
import ArcadePlayer from "@/components/arcade/arcade-player";

export default function ArcadePage() {
  return (
    <main className="min-h-screen bg-[#07111F] text-white">
      <header className="flex items-center justify-between border-b border-white/10 px-6 py-4">
        <Link
          href="/"
          className="text-sm font-bold tracking-widest text-cyan-300 transition hover:text-white"
        >
          CAMPUS ARCADE
        </Link>

        <Link
          href="/"
          className="rounded-lg border border-white/15 px-4 py-2 text-sm text-slate-300 transition hover:bg-white/10"
        >
          返回首页
        </Link>
      </header>

      <div className="mx-auto max-w-[1600px] px-4 py-6 md:px-8">
        <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-bold tracking-[0.3em] text-cyan-400">
              ARCADE SIMULATOR
            </p>

            <h1 className="mt-2 text-3xl font-black tracking-tight md:text-4xl">
              maimai DX Simulator
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              八方向环形判定 · Tap / Each / Break / Hold / Slide
            </p>
          </div>

          <span className="rounded-full border border-pink-400/30 bg-pink-400/10 px-4 py-2 text-xs font-bold tracking-wider text-pink-300">
            MAIMAI DX · PLAYABLE BUILD
          </span>
        </div>

        <ArcadePlayer />

        <p className="mt-6 text-center text-xs leading-6 text-slate-500">
          支持键盘与触屏输入，以及本地导入 AstroDX / Simai 谱面（maidata.txt + track.mp3 + bg.jpg）。
        </p>
      </div>
    </main>
  );
}