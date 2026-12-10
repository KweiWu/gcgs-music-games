
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReviewSubmissionButtons from "@/components/review-submission-buttons";

export const instant = false;

export default async function AdminSubmissionsPage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  // 使用当前项目的管理员权限检查
  const { data: isAdmin, error: roleError } = await supabase.rpc(
    "is_admin"
  );

  if (roleError || !isAdmin) {
    redirect("/");
  }

  // 读取待审核成绩及对应学生资料
  const { data: submissions, error } = await supabase
    .from("score_submissions")
    .select(`
      id,
      user_id,
      game,
      song_title,
      difficulty,
      score,
      rating,
      achieved_on,
      evidence_path,
      status,
      created_at
    `)
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  const userIds = [
    ...new Set((submissions ?? []).map((item) => item.user_id)),
  ];

  const { data: profiles, error: profilesError } =
    userIds.length > 0
      ? await supabase
          .from("profiles")
          .select("user_id, display_name, class_name")
          .in("user_id", userIds)
      : { data: [], error: null };

  if (profilesError) {
    console.error("读取学生资料失败：", profilesError.message);
  }

  const profileMap = new Map(
    (profiles ?? []).map((profile) => [profile.user_id, profile])
  );
  // 为私人截图生成 10 分钟有效的签名链接
  const submissionsWithImages = await Promise.all(
    (submissions ?? []).map(async (submission) => {
      if (!submission.evidence_path) {
        return { ...submission, imageUrl: null };
      }

      const { data: signedImage } = await supabase.storage
        .from("private-submissions")
        .createSignedUrl(submission.evidence_path, 600);

      return {
        ...submission,
        imageUrl: signedImage?.signedUrl ?? null,
      };
    })
  );

  return (
    <main className="min-h-screen bg-gradient-to-b from-cyan-50 via-white to-sky-50 px-5 py-10">
      <div className="mx-auto max-w-6xl">
        <Link
          href="/"
          className="text-sm font-medium text-cyan-700 hover:text-cyan-900"
        >
          ← 返回首页
        </Link>

        <header className="mt-8">
          <span className="rounded-full bg-cyan-100 px-4 py-2 text-sm font-semibold text-cyan-700">
            CAMPUS ARCADE · ADMIN
          </span>

          <h1 className="mt-6 text-3xl font-bold text-slate-800">
            成绩审核后台
          </h1>

          <p className="mt-3 text-sm text-[var(--md-on-surface-variant)]">
            查看玩家提交的成绩截图，并审核是否进入全校排行榜。
          </p>

          <Link
            href="/admin/verifications"
            className="mt-4 inline-flex rounded-full bg-[var(--md-secondary-container)] px-5 py-2 text-sm font-semibold text-[var(--md-on-secondary-container)] transition hover:brightness-95"
          >
            前往学籍认证审核
          </Link>
        </header>

        <section className="mt-8 rounded-[28px] bg-[var(--md-surface-container-low)] p-6 sm:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-xl font-bold text-[var(--md-on-surface)]">
              待审核成绩
            </h2>

            <span className="rounded-full bg-[var(--md-tertiary-container)] px-4 py-1.5 text-sm font-semibold text-[var(--md-on-tertiary-container)]">
              {submissions?.length ?? 0} 条待审核
            </span>
          </div>

          {error ? (
            <p className="mt-6 rounded-2xl bg-[var(--md-error-container)] p-4 text-sm text-[var(--md-on-error-container)]">
              读取失败：{error.message}
            </p>
          ) : submissionsWithImages.length === 0 ? (
            <div className="mt-8 rounded-[24px] bg-[var(--md-surface-container-lowest)] px-6 py-12 text-center">
              <p className="text-lg font-semibold text-[var(--md-on-surface)]">
                目前没有待审核成绩
              </p>

              <p className="mt-2 text-sm text-[var(--md-on-surface-variant)]">
                玩家提交的新成绩会显示在这里。
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              {submissionsWithImages.map((submission) => {
               const profile = profileMap.get(submission.user_id);

                return (
                  <article
                    key={submission.id}
                    className="rounded-[24px] bg-[var(--md-surface-container-lowest)] p-5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-slate-800">
                          {profile?.display_name || "未设置昵称"}
                        </h3>

                        <p className="mt-1 text-xs text-slate-400">
                          {profile?.class_name || "未填写班级"}
                        </p>

                        <p className="mt-1 text-xs text-cyan-700">
                          {submission.game === "maimai_dx"
                            ? "maimai DX"
                            : "CHUNITHM"}
                        </p>
                      </div>

                      <span className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
                        等待审核
                      </span>
                    </div>

                    <div className="mt-4">
                      <h4 className="text-lg font-bold text-slate-800">
                        {submission.song_title}
                      </h4>
                      <p className="mt-1 text-sm text-slate-500">
                        难度：{submission.difficulty}
                      </p>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-xl bg-cyan-50 p-4">
                        <p className="text-xs text-slate-500">Rating</p>
                        <p className="mt-1 text-xl font-bold text-cyan-700">
                          {submission.rating}
                        </p>
                      </div>

                      <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-xs text-slate-500">Score</p>
                        <p className="mt-1 text-xl font-bold text-slate-700">
                          {submission.score}
                        </p>
                      </div>

                      <div className="rounded-xl bg-slate-50 p-4">
                        <p className="text-xs text-slate-500">
                          成绩取得日期
                        </p>
                        <p className="mt-1 text-xl font-bold text-slate-700">
                          {submission.achieved_on}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5">
                      <h4 className="mb-3 text-sm font-semibold text-slate-700">
                        玩家上传的成绩截图
                      </h4>

                      {submission.imageUrl ? (
                        <a
                          href={submission.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="block"
                        >
                          <img
                            src={submission.imageUrl}
                            alt="玩家提交的成绩截图"
                            className="max-h-[600px] max-w-full rounded-xl border border-cyan-100 object-contain"
                          />

                          <p className="mt-2 text-xs text-cyan-700">
                            点击图片查看原图
                          </p>
                        </a>
                      ) : (
                        <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-700">
                          图片暂时无法读取，请检查截图文件和 Storage 权限。
                        </p>
                      )}
                    </div>

                    <p className="mt-4 break-all text-xs text-slate-400">
                      提交 ID：{submission.id}
                    </p>

                    <p className="mt-1 text-xs text-slate-400">
                      提交时间：
                      {new Date(submission.created_at).toLocaleString("zh-CN")}
                    </p>

                    <ReviewSubmissionButtons
                      submissionId={submission.id}
                    />
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}
