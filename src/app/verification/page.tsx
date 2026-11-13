
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import StudentVerificationForm from "@/components/student-verification-form";
import { createClient } from "@/lib/supabase/server";

export const instant = false;

export default async function VerificationPage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) redirect("/login");

  const [{ data: profile, error: profileError }, { data: requests, error: requestError }] =
    await Promise.all([
      supabase
        .from("profiles")
        .select("student_verification_status, class_name")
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
    <main className="min-h-screen bg-gradient-to-b from-cyan-50 via-white to-sky-50 px-5 py-12">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/profile"
          className="text-sm font-medium text-cyan-700 transition hover:text-cyan-900"
        >
          ← 返回个人资料
        </Link>

        <section className="mt-8 rounded-3xl border border-cyan-100 bg-white p-6 shadow-lg shadow-cyan-100/40 sm:p-10">
          <span className="rounded-full bg-cyan-100 px-4 py-2 text-sm font-semibold text-cyan-700">
            CAMPUS ARCADE · 学籍认证
          </span>

          <h1 className="mt-6 text-3xl font-bold tracking-tight text-slate-800">
            学籍人工审核
          </h1>

          <p className="mt-3 text-sm leading-7 text-slate-600">
            填写真实姓名，并上传学生证或校园卡照片。管理员核验通过后，你的账号才会获得已认证状态。
          </p>

          {error ? (
            <p className="mt-6 rounded-xl bg-red-50 p-4 text-sm text-red-700">
              暂时无法读取申请状态，请稍后刷新。
            </p>
          ) : profile?.student_verification_status === "verified" ? (
            <div className="mt-6 rounded-2xl border border-emerald-100 bg-emerald-50 p-5">
              <p className="font-bold text-emerald-800">
                学籍已认证
              </p>

              <p className="mt-2 text-sm text-emerald-700">
                审核确认班级：{profile.class_name || "请联系管理员补充"}
              </p>

              <p className="mt-2 text-sm leading-6 text-emerald-700">
                成绩审核仍单独进行；学籍认证不会自动通过任何成绩。
              </p>
            </div>
          ) : latest?.status === "pending" ? (
            <div className="mt-6 rounded-2xl border border-amber-100 bg-amber-50 p-5">
              <p className="font-bold text-amber-800">
                申请正在等待管理员审核
              </p>

              <p className="mt-2 text-sm leading-6 text-amber-700">
                申请提交于{" "}
                {new Date(latest.created_at).toLocaleString("zh-CN")}。
                审核期间不能重复提交。
              </p>
            </div>
          ) : (
            <>
              {latest?.status === "rejected" && (
                <div className="mt-6 rounded-2xl border border-red-100 bg-red-50 p-5">
                  <p className="font-bold text-red-800">
                    上次申请未通过
                  </p>

                  <p className="mt-2 whitespace-pre-wrap text-sm leading-6 text-red-700">
                    {latest.reviewer_note || "请检查资料后重新提交。"}
                  </p>
                </div>
              )}

              <StudentVerificationForm />
            </>
          )}
        </section>

        <p className="mt-6 text-center text-xs text-slate-400">
          学籍认证与游戏成绩审核分开处理
        </p>
      </div>
    </main>
  );
}
