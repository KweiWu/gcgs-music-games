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

  const { data: isAdmin, error: roleError } = await supabase.rpc("is_admin");

  if (roleError || !isAdmin) {
    redirect("/");
  }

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
      submitter_note,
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
    <main className="min-h-screen bg-[var(--md-surface)] text-[var(--md-on-surface)]">
      <header className="sticky top-0 z-20 border-b border-[var(--md-outline-variant)]/40 bg-[var(--md-surface)]/85 px-6 py-4 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between">
          <Link
            href="/"
            className="text-lg font-black tracking-wide text-[var(--md-primary)]"
          >
            ♪ CAMPUS ARCADE
          </Link>

          <div className="flex items-center gap-2">
            <Link
              href="/admin/verifications"
              className="rounded-full bg-[var(--md-secondary-container)] px-4 py-2 text-sm font-semibold text-[var(--md-on-secondary-container)] transition hover:brightness-95"
            >
              学籍认证审核
            </Link>
            <Link
              href="/"
              className="rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-semibold text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-secondary-container)]"
            >
              返回首页
            </Link>
          </div>
        </div>
      </header>

      <div className="mx-auto max-w-6xl px-6 py-10">
        <div className="mb-8">
          <p className="mb-2 text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
            ADMINISTRATION
          </p>

          <h1 className="text-3xl font-black text-[var(--md-on-surface)]">
            成绩审核后台
          </h1>

          <p className="mt-2.5 text-sm text-[var(--md-on-surface-variant)]">
            查看玩家手动提交的成绩截图，审核通过后进入全校排行榜。
          </p>
        </div>

        <section className="rounded-[28px] bg-[var(--md-surface-container-low)] p-6 sm:p-8">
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
                玩家手动上传的待审截图成绩会显示在这里。
              </p>
            </div>
          ) : (
            <div className="mt-6 space-y-5">
              {submissionsWithImages.map((submission) => {
                const profile = profileMap.get(submission.user_id);

                return (
                  <article
                    key={submission.id}
                    className="rounded-[24px] border border-[var(--md-outline-variant)]/40 bg-[var(--md-surface-container-lowest)] p-5 sm:p-6"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h3 className="font-bold text-[var(--md-on-surface)]">
                          {profile?.display_name || "未设置昵称"}
                        </h3>

                        <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                          {profile?.class_name || "未填写班级"}
                        </p>

                        <p className="mt-1 text-xs font-bold text-[var(--md-primary)]">
                          {submission.game === "maimai_dx"
                            ? "maimai DX"
                            : "CHUNITHM"}
                        </p>
                      </div>

                      <span className="rounded-full bg-[var(--md-tertiary-container)] px-3 py-1 text-xs font-bold text-[var(--md-on-tertiary-container)]">
                        等待审核
                      </span>
                    </div>

                    <div className="mt-4">
                      <h4 className="text-lg font-bold text-[var(--md-on-surface)]">
                        {submission.song_title}
                      </h4>
                      <p className="mt-1 text-sm text-[var(--md-on-surface-variant)]">
                        难度：{submission.difficulty}
                      </p>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-3">
                      <div className="rounded-2xl bg-[var(--md-primary-container)]/50 p-4">
                        <p className="text-xs text-[var(--md-on-surface-variant)]">
                          Rating
                        </p>
                        <p className="mt-1 text-xl font-black text-[var(--md-primary)]">
                          {submission.rating}
                        </p>
                      </div>

                      <div className="rounded-2xl bg-[var(--md-surface-container-low)] p-4">
                        <p className="text-xs text-[var(--md-on-surface-variant)]">
                          Score
                        </p>
                        <p className="mt-1 text-xl font-bold text-[var(--md-on-surface)]">
                          {submission.score.toLocaleString("en-US")}
                        </p>
                      </div>

                      <div className="rounded-2xl bg-[var(--md-surface-container-low)] p-4">
                        <p className="text-xs text-[var(--md-on-surface-variant)]">
                          成绩取得日期
                        </p>
                        <p className="mt-1 text-xl font-bold text-[var(--md-on-surface)]">
                          {submission.achieved_on || "—"}
                        </p>
                      </div>
                    </div>

                    <div className="mt-5">
                      <h4 className="mb-3 text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                        玩家上传的成绩凭证
                      </h4>

                      {!submission.evidence_path ? (
                        <p className="rounded-2xl bg-[var(--md-secondary-container)]/70 p-4 text-sm text-[var(--md-on-secondary-container)]">
                          {submission.submitter_note || "查分器同步记录（无图片附件）"}
                        </p>
                      ) : submission.imageUrl ? (
                        <a
                          href={submission.imageUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="block"
                        >
                          <img
                            src={submission.imageUrl}
                            alt="玩家提交的成绩截图"
                            className="max-h-[600px] max-w-full rounded-2xl border border-[var(--md-outline-variant)] object-contain"
                          />

                          <p className="mt-2 text-xs font-semibold text-[var(--md-primary)]">
                            点击图片查看原图 ↗
                          </p>
                        </a>
                      ) : (
                        <p className="rounded-2xl bg-[var(--md-error-container)] p-4 text-sm text-[var(--md-on-error-container)]">
                          图片暂时无法读取，请检查截图文件和 Storage 权限。
                        </p>
                      )}
                    </div>

                    <p className="mt-4 break-all text-xs text-[var(--md-on-surface-variant)]">
                      提交 ID：{submission.id}
                    </p>

                    <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                      提交时间：
                      {new Date(submission.created_at).toLocaleString("zh-CN")}
                    </p>

                    <ReviewSubmissionButtons submissionId={submission.id} />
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
