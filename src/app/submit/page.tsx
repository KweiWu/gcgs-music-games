
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ScoreSubmissionForm from "@/components/score-submission-form";

export const instant = false;

export default async function SubmitPage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  return (
    <main className="min-h-screen bg-[var(--md-surface)] px-5 py-12 text-[var(--md-on-surface)]">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-semibold text-[var(--md-primary)] transition hover:bg-[var(--md-secondary-container)]"
        >
          ← 返回首页
        </Link>

        <div className="mt-8 rounded-[28px] bg-[var(--md-surface-container-low)] p-6 sm:p-10">
          <div className="mb-8">
            <span className="inline-block rounded-full bg-[var(--md-primary-container)] px-4 py-1.5 text-xs font-bold tracking-wider text-[var(--md-on-primary-container)]">
              CAMPUS ARCADE
            </span>

            <h1 className="mt-5 text-3xl font-black tracking-tight text-[var(--md-on-surface)]">
              提交游戏成绩
            </h1>

            <p className="mt-2.5 text-sm leading-6 text-[var(--md-on-surface-variant)]">
              上传你的游戏成绩截图，填写成绩资料。审核通过后即可进入全校排行榜。
            </p>
          </div>

          <ScoreSubmissionForm />
        </div>

        <p className="mt-6 text-center text-xs text-[var(--md-on-surface-variant)]">
          CAMPUS ARCADE · 全校音游排名
        </p>
      </div>
    </main>
  );
}
