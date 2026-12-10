
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import StudentVerificationReviewActions from "@/components/student-verification-review-actions";
import { createClient } from "@/lib/supabase/server";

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
};

function getApplicantField(
  note: string | null,
  fieldName: string
) {
  if (!note) return "未填写";

  const line = note
    .split("\n")
    .find((item) => item.trim().startsWith(`${fieldName}：`));

  if (!line) return "未填写";

  return line.substring(`${fieldName}：`.length).trim() || "未填写";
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

  // 检查当前用户是否为管理员
  const {
    data: isAdmin,
    error: adminError,
  } = await supabase.rpc("is_admin");

  if (adminError || !isAdmin) {
    redirect("/");
  }

  // 获取待审核的学籍认证申请
  const {
    data: requestData,
    error: requestError,
  } = await supabase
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

  // 获取申请人的个人资料
  const userIds = [
    ...new Set(requests.map((request) => request.user_id)),
  ];

  let profiles: StudentProfile[] = [];

  if (userIds.length > 0) {
    const {
      data: profileData,
    } = await supabase
      .from("profiles")
      .select("user_id, display_name")
      .in("user_id", userIds);

    profiles = (profileData ?? []) as StudentProfile[];
  }

  const profileMap = new Map(
    profiles.map((profile) => [
      profile.user_id,
      profile.display_name,
    ])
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

          <Link
            href="/"
            className="rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-semibold text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-secondary-container)]"
          >
            返回首页
          </Link>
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
            查看学生提交的学籍认证资料，并进行人工审核。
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

            <div className="rounded-xl bg-[#E8F7F9] px-4 py-3 text-sm font-medium text-[#478A98]">
              人工审核
            </div>
          </div>
        </div>

        {requestError ? (
          <div className="rounded-2xl border border-red-200 bg-red-50 p-5 text-sm text-red-700">
            读取申请失败：{requestError.message}
          </div>
        ) : requests.length === 0 ? (
          <div className="rounded-2xl border border-[#DCEFF2] bg-white px-6 py-16 text-center">
            <div className="text-lg font-semibold">
              暂无待审核申请
            </div>

            <p className="mt-2 text-sm text-[#7899A1]">
              当前没有需要处理的学籍认证申请。
            </p>
          </div>
        ) : (
          <div className="space-y-5">
            {requests.map((request) => {
              const displayName =
                profileMap.get(request.user_id) || "未设置昵称";

              const realName = getApplicantField(
                request.applicant_note,
                "真实姓名"
              );

              const className = getApplicantField(
                request.applicant_note,
                "班级"
              );

              const cardNumber = getApplicantField(
                request.applicant_note,
                "校园卡卡号"
              );

              return (
                <article
                  key={request.id}
                  className="rounded-2xl border border-[#DCEFF2] bg-white p-6 shadow-sm"
                >
                  <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-lg font-bold">
                        {displayName}
                      </h2>

                      <p className="mt-1 text-xs text-[#91AEB5]">
                        用户 ID：{request.user_id}
                      </p>
                    </div>

                    <span className="rounded-full bg-[#FFF4DA] px-3 py-1 text-xs font-semibold text-[#A77A2D]">
                      待审核
                    </span>
                  </div>

                  <div className="grid gap-4 rounded-xl bg-[#F5FBFC] p-5 sm:grid-cols-2">
                    <div>
                      <p className="text-xs text-[#7899A1]">
                        真实姓名
                      </p>
                      <p className="mt-1 font-medium">
                        {realName}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#7899A1]">
                        班级
                      </p>
                      <p className="mt-1 font-medium">
                        {className}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#7899A1]">
                        校园卡卡号
                      </p>
                      <p className="mt-1 font-medium">
                        {cardNumber}
                      </p>
                    </div>

                    <div>
                      <p className="text-xs text-[#7899A1]">
                        提交时间
                      </p>
                      <p className="mt-1 font-medium">
                        {new Date(request.created_at).toLocaleString(
                          "zh-CN",
                          { timeZone: "Asia/Shanghai" }
                        )}
                      </p>
                    </div>
                  </div>

                  <div className="mt-5 border-t border-[#E8F1F3] pt-5">
                    <StudentVerificationReviewActions
                      verificationId={request.id}
                    />
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </main>
  );
}
