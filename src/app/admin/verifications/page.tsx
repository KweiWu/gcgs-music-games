import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import StudentVerificationReviewActions from "@/components/student-verification-review-actions";
import AdminVerificationDetail from "@/components/admin-verification-detail";
import { createClient } from "@/lib/supabase/server";
import { formatAcademicProgram } from "@/lib/programs";

export const instant = false;

type VerificationRequest = {
  id: string;
  user_id: string;
  applicant_note: string | null;
  status: string;
  created_at: string;
};

type StudentProfile = {
  user_id: string;
  display_name: string;
  academic_program: string | null;
  class_name: string | null;
};

function getApplicantField(note: string | null, fieldNames: string[]) {
  if (!note) return "";

  const lines = note.split("\n").map((item) => item.trim());
  for (const fieldName of fieldNames) {
    const prefix = `${fieldName}：`;
    const matched = lines.find((line) => line.startsWith(prefix));
    if (matched) {
      const val = matched.substring(prefix.length).trim();
      if (val) return val;
    }
  }

  return "";
}

export default async function AdminVerificationsPage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: isAdmin, error: adminError } = await supabase.rpc("is_admin");

  if (adminError || !isAdmin) {
    redirect("/");
  }

  const { data: requestData, error: requestError } = await supabase
    .from("student_verification_requests")
    .select(`
      id,
      user_id,
      applicant_note,
      status,
      created_at
    `)
    .eq("status", "pending")
    .order("created_at", { ascending: true });

  const requests = (requestData ?? []) as VerificationRequest[];

  const userIds = [...new Set(requests.map((request) => request.user_id))];

  let profiles: StudentProfile[] = [];

  if (userIds.length > 0) {
    const { data: profileData } = await supabase
      .from("profiles")
      .select("user_id, display_name, academic_program, class_name")
      .in("user_id", userIds);

    profiles = (profileData ?? []) as StudentProfile[];
  }

  const profileMap = new Map(
    profiles.map((profile) => [profile.user_id, profile])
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
              href="/admin/submissions"
              className="rounded-full bg-[var(--md-secondary-container)] px-4 py-2 text-sm font-semibold text-[var(--md-on-secondary-container)] transition hover:brightness-95"
            >
              成绩审核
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

      <section className="mx-auto max-w-6xl px-6 py-10">
        <div className="mb-8">
          <p className="mb-2 text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
            ADMINISTRATION
          </p>

          <h1 className="text-3xl font-black text-[var(--md-on-surface)]">
            学籍认证审核
          </h1>

          <p className="mt-2.5 text-sm text-[var(--md-on-surface-variant)]">
            为保护学生隐私，姓名与学号默认隐藏，请仅在核验存疑时按需展开核对。
          </p>
        </div>

        <div className="mb-6 rounded-[24px] bg-[var(--md-surface-container-low)] p-6">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm font-semibold text-[var(--md-on-surface-variant)]">
                待审核申请
              </p>

              <p className="mt-1 text-3xl font-black text-[var(--md-primary)]">
                {requests.length}
              </p>
            </div>

            <div className="rounded-full bg-[var(--md-primary-container)] px-4 py-2 text-xs font-bold text-[var(--md-on-primary-container)]">
              隐私受控审核
            </div>
          </div>
        </div>

        {requestError ? (
          <div className="rounded-2xl bg-[var(--md-error-container)] p-5 text-sm text-[var(--md-on-error-container)]">
            读取申请失败：{requestError.message}
          </div>
        ) : requests.length === 0 ? (
          <div className="rounded-[28px] bg-[var(--md-surface-container-low)] px-6 py-16 text-center">
            <div className="text-lg font-bold text-[var(--md-on-surface)]">
              暂无待审核申请
            </div>

            <p className="mt-2 text-sm text-[var(--md-on-surface-variant)]">
              当前没有需要处理的学籍认证申请。
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {requests.map((request) => {
              const profile = profileMap.get(request.user_id);
              const displayName = profile?.display_name || "未设置昵称";

              const program =
                getApplicantField(request.applicant_note, ["学部"]) ||
                formatAcademicProgram(profile?.academic_program);
              const className =
                getApplicantField(request.applicant_note, ["班级"]) ||
                profile?.class_name ||
                "未填写";
              const realName =
                getApplicantField(request.applicant_note, [
                  "姓名",
                  "真实姓名",
                ]) || "未填写";
              const studentId =
                getApplicantField(request.applicant_note, [
                  "学号",
                  "校园卡卡号",
                ]) || "未填写";

              const createdAtText = new Date(
                request.created_at
              ).toLocaleString("zh-CN", { timeZone: "Asia/Shanghai" });

              return (
                <article
                  key={request.id}
                  className="rounded-[24px] border border-[var(--md-outline-variant)]/40 bg-[var(--md-surface-container-lowest)] p-6"
                >
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold text-[var(--md-on-surface)]">
                        {displayName}
                      </h2>

                      <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                        用户 ID：{request.user_id}
                      </p>
                    </div>

                    <span className="rounded-full bg-[var(--md-tertiary-container)] px-3 py-1 text-xs font-bold text-[var(--md-on-tertiary-container)]">
                      待审核
                    </span>
                  </div>

                  <AdminVerificationDetail
                    program={program}
                    className={className}
                    realName={realName}
                    studentId={studentId}
                    createdAtText={createdAtText}
                  />

                  <StudentVerificationReviewActions
                    verificationId={request.id}
                  />
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
