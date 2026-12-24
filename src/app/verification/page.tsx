import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import StudentVerificationForm from "@/components/student-verification-form";
import { createClient } from "@/lib/supabase/server";
import { formatAcademicProgram } from "@/lib/programs";

export const instant = false;

export default async function VerificationPage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [
    { data: profile, error: profileError },
    { data: requests, error: requestError },
  ] = await Promise.all([
    supabase
      .from("profiles")
      .select("student_verification_status, class_name, academic_program")
      .eq("user_id", user.id)
      .maybeSingle(),

    supabase
      .from("student_verification_requests")
      .select("id, status, reviewer_note, created_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(1),
  ]);

  const error = profileError || requestError;
  const latest = requests?.[0];

  return (
    <main className="min-h-screen bg-[var(--md-surface)] px-5 py-12 text-[var(--md-on-surface)]">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/profile"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-semibold text-[var(--md-primary)] transition hover:bg-[var(--md-secondary-container)]"
        >
          ← 返回个人资料
        </Link>

        <section className="mt-8 rounded-[28px] bg-[var(--md-surface-container-low)] p-6 sm:p-10">
          <span className="inline-block rounded-full bg-[var(--md-primary-container)] px-4 py-1.5 text-xs font-bold tracking-wider text-[var(--md-on-primary-container)]">
            CAMPUS ARCADE · 学籍认证
          </span>

          <h1 className="mt-5 text-3xl font-black tracking-tight text-[var(--md-on-surface)]">
            学籍认证
          </h1>

          <p className="mt-2.5 text-sm leading-7 text-[var(--md-on-surface-variant)]">
            只需填写所属学部、班级、姓名（中英文均可）和学号即可完成认证申请，无需上传证件照片。
          </p>

          {error ? (
            <p className="mt-6 rounded-2xl bg-[var(--md-error-container)] p-4 text-sm text-[var(--md-on-error-container)]">
              暂时无法读取申请状态，请稍后刷新。
            </p>
          ) : profile?.student_verification_status === "verified" ? (
            <div className="mt-6 rounded-[24px] bg-[var(--md-primary-container)]/70 p-5 text-[var(--md-on-primary-container)]">
              <p className="font-bold">学籍已认证 ✓</p>

              <p className="mt-2 text-sm">
                所属学部：{formatAcademicProgram(profile.academic_program)} · 班级：
                {profile.class_name || "未填写"}
              </p>

              <p className="mt-2 text-xs leading-6 opacity-90">
                你的身份已通过核验，现在可以直接从查分器同步上传成绩或手动提交成绩截图。
              </p>
            </div>
          ) : latest?.status === "pending" ? (
            <div className="mt-6 rounded-[24px] bg-[var(--md-secondary-container)] p-5 text-[var(--md-on-secondary-container)]">
              <p className="font-bold">申请正在等待核验</p>

              <p className="mt-2 text-sm leading-6">
                申请提交于{" "}
                {new Date(latest.created_at).toLocaleString("zh-CN")}
                。核验期间无需重复提交；你的姓名与学号受隐私保护，保证开发者不会随意查看或公开。
              </p>
            </div>
          ) : (
            <>
              {latest?.status === "rejected" && (
                <div className="mt-6 rounded-[24px] bg-[var(--md-error-container)] p-5">
                  <p className="font-bold text-[var(--md-on-error-container)]">
                    上次申请未通过
                  </p>

                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-[var(--md-on-error-container)]">
                    {latest.reviewer_note || "请核对学部、班级、姓名与学号后重新提交。"}
                  </p>
                </div>
              )}

              <StudentVerificationForm
                initialAcademicProgram={profile?.academic_program}
                initialClassName={profile?.class_name}
              />
            </>
          )}
        </section>

        <p className="mt-6 text-center text-xs text-[var(--md-on-surface-variant)]">
          个人敏感信息仅限本校学籍核验，保证开发者不会日常查看或对外展示
        </p>
      </div>
    </main>
  );
}
