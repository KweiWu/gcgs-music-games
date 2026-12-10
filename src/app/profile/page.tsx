
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import EditProfile from "@/components/edit-profile";
import AvatarUpload from "@/components/avatar-upload";
import WaterfishRecordsPreview from "@/components/waterfish-records-preview";

export const instant = false;

export default async function ProfilePage() {
  await connection();

  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: profile } = await supabase
    .from("profiles")
    .select(
      "display_name, class_name, academic_program, account_status, student_verification_status, created_at"
    )
    .eq("user_id", user.id)
    .maybeSingle();

  // 从公开头像 bucket 检查当前用户是否已经上传头像
  const { data: avatarFiles } = await supabase.storage
    .from("avatars")
    .list(user.id, {
      search: "avatar.webp",
    });

  const hasAvatar = avatarFiles?.some(
    (file) => file.name === "avatar.webp"
  );

  const currentAvatar = hasAvatar
    ? supabase.storage
        .from("avatars")
        .getPublicUrl(`${user.id}/avatar.webp`).data.publicUrl
    : null;

  // 查询当前用户的水鱼绑定状态
  let waterfishConnected = false;

  try {
    const admin = createAdminClient();

    const { data: providerConnection } = await admin
      .from("provider_connections")
      .select("id")
      .eq("user_id", user.id)
      .eq("provider", "waterfish")
      .maybeSingle();

    waterfishConnected = Boolean(providerConnection);
  } catch {
    // 数据库表尚未部署或查询失败时，不影响个人资料页面。
  }

  const verificationStatus = profile?.student_verification_status;

  const verificationLabel =
    verificationStatus === "verified"
      ? "已通过人工审核"
      : verificationStatus === "rejected"
        ? "认证申请未通过"
        : "尚未完成学籍认证";

  const verificationLinkLabel =
    verificationStatus === "verified"
      ? "查看认证信息"
      : "提交学籍认证申请 →";

  return (
    <main className="min-h-screen bg-[var(--md-surface)] px-6 py-12 text-[var(--md-on-surface)]">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-semibold text-[var(--md-primary)] transition hover:bg-[var(--md-secondary-container)]"
        >
          ← 返回首页
        </Link>

        <section className="mt-8 rounded-[28px] bg-[var(--md-surface-container-low)] p-8">
          <p className="text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
            PLAYER PROFILE
          </p>

          <h1 className="mt-2 text-3xl font-black text-[var(--md-on-surface)]">
            个人资料
          </h1>

          <AvatarUpload
            userId={user.id}
            currentAvatar={currentAvatar}
          />

          <div className="mt-8 space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[20px] bg-[var(--md-surface-container-lowest)] p-4">
                <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  昵称
                </p>
                <p className="mt-1 text-lg font-bold text-[var(--md-on-surface)]">
                  {profile?.display_name || "未设置"}
                </p>
              </div>

              <div className="rounded-[20px] bg-[var(--md-surface-container-lowest)] p-4">
                <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  所属学部
                </p>
                <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
                  {profile?.academic_program || "暂无资料"}
                </p>
              </div>

              <div className="rounded-[20px] bg-[var(--md-surface-container-lowest)] p-4">
                <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  班级
                </p>
                <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
                  {profile?.class_name || "学籍认证通过后由管理员确认"}
                </p>
                <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                  班级信息由管理员通过学籍认证申请确认。
                </p>
              </div>

              <div className="rounded-[20px] bg-[var(--md-surface-container-lowest)] p-4">
                <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  邮箱
                </p>
                <p className="mt-1 truncate font-semibold text-[var(--md-on-surface)]">
                  {user.email || "暂无邮箱"}
                </p>
              </div>
            </div>

            <div className="rounded-[24px] bg-[var(--md-secondary-container)]/60 p-5">
              <p className="text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                学籍认证状态
              </p>

              <p className="mt-1 font-bold text-[var(--md-on-secondary-container)]">
                {verificationLabel}
              </p>

              <Link
                href="/verification"
                className="mt-3 inline-flex rounded-full bg-[var(--md-surface-container-lowest)] px-4 py-1.5 text-xs font-bold text-[var(--md-primary)] transition hover:brightness-95"
              >
                {verificationLinkLabel}
              </Link>
            </div>

            <div className="rounded-[24px] bg-[var(--md-surface-container-lowest)] p-5">
              <p className="text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                第三方查分器绑定
              </p>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[var(--md-on-surface)]">
                    水鱼查分器（Diving-Fish）
                  </p>
                  <p className="mt-1 text-sm text-[var(--md-on-surface-variant)]">
                    {waterfishConnected
                      ? "账号已成功绑定"
                      : "尚未绑定水鱼账号"}
                  </p>
                </div>

                <Link
                  href="/api/auth/waterfish/connect"
                  className="inline-flex rounded-full bg-[var(--md-primary)] px-5 py-2.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110"
                >
                  {waterfishConnected ? "重新绑定" : "绑定水鱼账号"}
                </Link>
              </div>

              <p className="mt-3 text-xs text-[var(--md-on-surface-variant)]">
                绑定后，网站将通过授权读取你的 maimai DX 和 CHUNITHM 成绩。
              </p>
            </div>

            {waterfishConnected && <WaterfishRecordsPreview />}

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="rounded-[20px] bg-[var(--md-surface-container-lowest)] p-4">
                <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  账号状态
                </p>
                <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
                  {profile?.account_status === "active"
                    ? "正常"
                    : profile?.account_status === "disabled"
                      ? "已停用"
                      : "暂无资料"}
                </p>
              </div>

              <div className="rounded-[20px] bg-[var(--md-surface-container-lowest)] p-4">
                <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  注册时间
                </p>
                <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
                  {profile?.created_at
                    ? new Date(profile.created_at).toLocaleDateString("zh-CN")
                    : "暂无资料"}
                </p>
              </div>
            </div>
          </div>

          <EditProfile
            initialNickname={profile?.display_name || ""}
          />
        </section>
      </div>
    </main>
  );
}
