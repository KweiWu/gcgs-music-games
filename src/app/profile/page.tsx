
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
    <main className="min-h-screen bg-[#F0FBFC] px-6 py-12 text-[#28505B]">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="text-sm font-semibold text-[#168FA5] hover:underline"
        >
          ← 返回首页
        </Link>

        <section className="mt-8 rounded-3xl border border-[#D5F0F2] bg-white p-8 shadow-sm">
          <p className="text-sm font-semibold tracking-widest text-[#19AFC2]">
            PLAYER PROFILE
          </p>

          <h1 className="mt-3 text-3xl font-bold">个人资料</h1>

          <AvatarUpload
            userId={user.id}
            currentAvatar={currentAvatar}
          />

          <div className="mt-8 space-y-5">
            <div>
              <p className="text-sm text-[#7899A1]">昵称</p>
              <p className="mt-1 text-lg font-bold">
                {profile?.display_name || "未设置"}
              </p>
            </div>

            <div>
              <p className="text-sm text-[#7899A1]">班级</p>
              <p className="mt-1 font-medium">
                {profile?.class_name || "学籍认证通过后由管理员确认"}
              </p>
              <p className="mt-1 text-xs text-[#7899A1]">
                班级信息由管理员通过学籍认证申请确认。
              </p>
            </div>

            <div>
              <p className="text-sm text-[#7899A1]">所属学部</p>
              <p className="mt-1 font-medium">
                {profile?.academic_program || "暂无资料"}
              </p>
            </div>

            <div>
              <p className="text-sm text-[#7899A1]">邮箱</p>
              <p className="mt-1 font-medium">
                {user.email || "暂无邮箱"}
              </p>
            </div>

            <div className="rounded-2xl bg-[#F0FBFC] p-5">
              <p className="text-sm text-[#7899A1]">学籍认证状态</p>

              <p className="mt-1 font-semibold">
                {verificationLabel}
              </p>

              <Link
                href="/verification"
                className="mt-3 inline-flex text-sm font-bold text-[#168FA5] hover:underline"
              >
                {verificationLinkLabel}
              </Link>
            </div>

            <div className="rounded-2xl border border-[#D5F0F2] p-5">
              <p className="text-sm text-[#7899A1]">
                第三方查分器绑定
              </p>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-semibold">
                    水鱼查分器（Diving-Fish）
                  </p>
                  <p className="mt-1 text-sm text-[#7899A1]">
                    {waterfishConnected
                      ? "账号已成功绑定"
                      : "尚未绑定水鱼账号"}
                  </p>
                </div>

                <Link
                  href="/api/auth/waterfish/connect"
                  className="inline-flex rounded-xl bg-[#168FA5] px-5 py-2.5 text-sm font-bold text-white transition hover:bg-[#11788A]"
                >
                  {waterfishConnected ? "重新绑定" : "绑定水鱼账号"}
                </Link>
              </div>

              <p className="mt-3 text-xs text-[#7899A1]">
                绑定后，网站将通过授权读取你的 maimai DX 和 CHUNITHM 成绩。
              </p>
            </div>

            {waterfishConnected && <WaterfishRecordsPreview />}

            <div>
              <p className="text-sm text-[#7899A1]">账号状态</p>
              <p className="mt-1 font-medium">
                {profile?.account_status === "active"
                  ? "正常"
                  : profile?.account_status === "disabled"
                    ? "已停用"
                    : "暂无资料"}
              </p>
            </div>
          </div>

          <div className="mt-8 border-t border-[#E4F3F4] pt-6">
            <p className="text-sm text-[#7899A1]">注册时间</p>

            <p className="mt-1 font-medium">
              {profile?.created_at
                ? new Date(profile.created_at).toLocaleDateString("zh-CN")
                : "暂无资料"}
            </p>
          </div>

          <EditProfile
            initialNickname={profile?.display_name || ""}
          />
        </section>
      </div>
    </main>
  );
}
