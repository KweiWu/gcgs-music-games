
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
    <main className="min-h-screen bg-gradient-to-b from-cyan-50 via-white to-sky-50 px-5 py-12">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="text-sm font-medium text-cyan-700 transition hover:text-cyan-900"
        >
          ← 返回首页
        </Link>

        <div className="mt-8 rounded-3xl border border-cyan-100 bg-white p-6 shadow-lg shadow-cyan-100/50 sm:p-10">
          <div className="mb-8">
            <span className="rounded-full bg-cyan-100 px-4 py-2 text-sm font-semibold text-cyan-700">
              CAMPUS ARCADE
            </span>

            <h1 className="mt-6 text-3xl font-bold tracking-tight text-slate-800">
              提交游戏成绩
            </h1>

            <p className="mt-3 text-sm leading-6 text-slate-500">
              上传你的游戏成绩截图，填写成绩资料。审核通过后即可进入全校排行榜。
            </p>
          </div>

          <ScoreSubmissionForm />
        </div>

        <p className="mt-6 text-center text-xs text-slate-400">
          CAMPUS ARCADE · 全校音游排名
        </p>
      </div>
    </main>
  );
}
