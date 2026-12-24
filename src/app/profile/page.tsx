
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import EditProfile from "@/components/edit-profile";
import AvatarUpload from "@/components/avatar-upload";
import WaterfishRecordsPreview from "@/components/waterfish-records-preview";
import LxnsRecordsPreview from "@/components/lxns-records-preview";
import ProviderDisconnectButton from "@/components/provider-disconnect-button";
import { formatAcademicProgram } from "@/lib/programs";

export const instant = false;

type ProfilePageProps = {
  searchParams: Promise<{ waterfish?: string; lxns?: string; gexzh?: string }>;
};

const WATERFISH_STATUS_MESSAGES: Record<
  string,
  { tone: "success" | "error"; text: string }
> = {
  connected: {
    tone: "success",
    text: "水鱼查分器账号绑定成功！现在可以点击下方「读取我的成绩」同步查看成绩。",
  },
  denied: {
    tone: "error",
    text: "你取消了水鱼账号授权，绑定未完成。",
  },
  session_mismatch: {
    tone: "error",
    text: "登录会话已变化，请确认当前校园账号后重新点击「绑定水鱼账号」。",
  },
  missing_config: {
    tone: "error",
    text: "服务端尚未配置水鱼 OAuth 凭据（WATERFISH_CLIENT_ID / SECRET），请联系管理员检查环境变量。",
  },
  oauth_error: {
    tone: "error",
    text: "水鱼授权回调失败，请检查回调地址配置或稍后重试绑定。",
  },
};

const LXNS_STATUS_MESSAGES: Record<
  string,
  { tone: "success" | "error"; text: string }
> = {
  connected: {
    tone: "success",
    text: "落雪查分器账号绑定成功！现在可以点击下方「读取我的成绩」同步查看成绩。",
  },
  denied: {
    tone: "error",
    text: "你取消了落雪账号授权，绑定未完成。",
  },
  session_mismatch: {
    tone: "error",
    text: "登录会话已变化，请确认当前校园账号后重新点击「绑定落雪账号」。",
  },
  missing_config: {
    tone: "error",
    text: "服务端尚未配置落雪 OAuth 凭据（LXNS_CLIENT_ID / SECRET），请联系管理员检查环境变量。",
  },
  oauth_error: {
    tone: "error",
    text: "落雪授权回调失败，请检查回调地址配置或稍后重试绑定。",
  },
};

const GEXZH_STATUS_MESSAGES: Record<
  string,
  { tone: "success" | "error"; text: string }
> = {
  welcome: {
    tone: "success",
    text: "已通过鸽小站登录并自动完成学籍认证！你可以在下方修改昵称或绑定查分器。",
  },
  connected: {
    tone: "success",
    text: "鸽小站账号绑定成功！已自动完成学籍认证，后续可直接使用鸽小站一键登录。",
  },
  denied: {
    tone: "error",
    text: "你取消了鸽小站账号授权，绑定未完成。",
  },
  session_mismatch: {
    tone: "error",
    text: "登录会话已变化，请确认当前校园账号后重新点击「绑定鸽小站账号」。",
  },
  already_bound: {
    tone: "error",
    text: "该鸽小站账号已绑定到其他校园账号，不能重复绑定。",
  },
  missing_config: {
    tone: "error",
    text: "鸽小站登录应用正在审核接入中，待审核通过配置密钥后即可启用免审绑定，目前请先使用下方学籍认证。",
  },
  oauth_error: {
    tone: "error",
    text: "鸽小站授权回调失败，请稍后重试。",
  },
};

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  await connection();
  const {
    waterfish: waterfishStatus,
    lxns: lxnsStatus,
    gexzh: gexzhStatus,
  } = await searchParams;
  const waterfishNotice = waterfishStatus
    ? WATERFISH_STATUS_MESSAGES[waterfishStatus]
    : undefined;
  const lxnsNotice = lxnsStatus ? LXNS_STATUS_MESSAGES[lxnsStatus] : undefined;
  const gexzhNotice = gexzhStatus
    ? GEXZH_STATUS_MESSAGES[gexzhStatus]
    : undefined;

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

  const avatarFile = avatarFiles?.find((file) => file.name === "avatar.webp");

  const currentAvatar = avatarFile
    ? `${
        supabase.storage
          .from("avatars")
          .getPublicUrl(`${user.id}/avatar.webp`).data.publicUrl
      }?t=${avatarFile.updated_at ?? "0"}`
    : null;

  // 查询当前用户的第三方绑定状态（水鱼 + 落雪 + 鸽小站）
  let waterfishConnected = false;
  let lxnsConnected = false;
  let gexzhConnected = false;

  try {
    const admin = createAdminClient();

    const { data: providerConnections } = await admin
      .from("provider_connections")
      .select("provider")
      .eq("user_id", user.id)
      .in("provider", ["waterfish", "lxns", "gexzh"]);

    const providers = new Set(
      (providerConnections ?? []).map((row) => row.provider)
    );
    waterfishConnected = providers.has("waterfish");
    lxnsConnected = providers.has("lxns");
    gexzhConnected = providers.has("gexzh");
  } catch {
    // 数据库表尚未部署或查询失败时，不影响个人资料页面。
  }

  const isGexzhSyntheticAccount = Boolean(
    user.email?.toLowerCase().endsWith("@gexzh.campus.local")
  );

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
                  {formatAcademicProgram(profile?.academic_program)}
                </p>
              </div>

              <div className="rounded-[20px] bg-[var(--md-surface-container-lowest)] p-4">
                <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  班级
                </p>
                <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
                  {profile?.class_name || "待填写"}
                </p>
                <p className="mt-1 text-xs text-[var(--md-on-surface-variant)]">
                  学籍认证提交时可确认所属学部与班级。
                </p>
              </div>

              <div className="rounded-[20px] bg-[var(--md-surface-container-lowest)] p-4">
                <p className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
                  邮箱
                </p>
                <p className="mt-1 truncate font-semibold text-[var(--md-on-surface)]">
                  {isGexzhSyntheticAccount
                    ? "鸽小站快捷登录账号"
                    : user.email || "暂无邮箱"}
                </p>
              </div>
            </div>

            <div className="rounded-[24px] bg-[var(--md-secondary-container)]/60 p-5">
              <p className="text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                学籍认证状态
              </p>

              <p className="mt-1 font-bold text-[var(--md-on-secondary-container)]">
                {verificationStatus === "verified" && gexzhConnected
                  ? "已通过认证（鸽小站免审）"
                  : verificationLabel}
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
                鸽小站账号绑定
              </p>

              <div className="mt-2 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-[var(--md-on-surface)]">
                    鸽小站（Gexzh）
                  </p>
                  <p className="mt-1 text-sm text-[var(--md-on-surface-variant)]">
                    {gexzhConnected
                      ? "已绑定鸽小站账号（免学籍认证，支持一键登录）"
                      : "未绑定鸽小站账号，绑定后免学籍认证并支持快捷登录"}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="/api/auth/gexzh/connect?mode=bind"
                    className="inline-flex rounded-full bg-[var(--md-secondary)] px-5 py-2.5 text-sm font-bold text-[var(--md-on-secondary)] transition hover:brightness-110"
                  >
                    {gexzhConnected ? "重新绑定" : "绑定鸽小站账号"}
                  </a>
                  {gexzhConnected && !isGexzhSyntheticAccount && (
                    <ProviderDisconnectButton
                      provider="gexzh"
                      providerLabel="鸽小站账号"
                    />
                  )}
                </div>
              </div>

              {gexzhNotice && (
                <div
                  className={`mt-4 rounded-2xl px-4 py-3 text-sm font-medium ${
                    gexzhNotice.tone === "success"
                      ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
                      : "bg-[var(--md-error-container)] text-[var(--md-on-error-container)]"
                  }`}
                >
                  {gexzhNotice.text}
                </div>
              )}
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

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href="/api/auth/waterfish/connect"
                    className="inline-flex rounded-full bg-[var(--md-primary)] px-5 py-2.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110"
                  >
                    {waterfishConnected ? "重新绑定" : "绑定水鱼账号"}
                  </Link>
                  {waterfishConnected && (
                    <ProviderDisconnectButton
                      provider="waterfish"
                      providerLabel="水鱼查分器"
                    />
                  )}
                </div>
              </div>

              <p className="mt-3 text-xs text-[var(--md-on-surface-variant)]">
                绑定后，网站将通过授权读取你的 maimai DX 和 CHUNITHM 成绩。
              </p>

              {waterfishNotice && (
                <div
                  className={`mt-4 rounded-2xl px-4 py-3 text-sm font-medium ${
                    waterfishNotice.tone === "success"
                      ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
                      : "bg-[var(--md-error-container)] text-[var(--md-on-error-container)]"
                  }`}
                >
                  {waterfishNotice.text}
                </div>
              )}

              <div className="mt-5 border-t border-[var(--md-outline-variant)]/40 pt-5">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="font-bold text-[var(--md-on-surface)]">
                      落雪查分器（LXNS）
                    </p>
                    <p className="mt-1 text-sm text-[var(--md-on-surface-variant)]">
                      {lxnsConnected
                        ? "账号已成功绑定"
                        : "尚未绑定落雪账号"}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/api/auth/lxns/connect"
                      className="inline-flex rounded-full bg-[var(--md-tertiary)] px-5 py-2.5 text-sm font-bold text-[var(--md-on-tertiary)] transition hover:brightness-110"
                    >
                      {lxnsConnected ? "重新绑定" : "绑定落雪账号"}
                    </Link>
                    {lxnsConnected && (
                      <ProviderDisconnectButton
                        provider="lxns"
                        providerLabel="落雪查分器"
                      />
                    )}
                  </div>
                </div>

                <p className="mt-3 text-xs text-[var(--md-on-surface-variant)]">
                  绑定后，网站将通过落雪 OAuth 授权读取你的 maimai DX 和 CHUNITHM 成绩。
                </p>

                {lxnsNotice && (
                  <div
                    className={`mt-4 rounded-2xl px-4 py-3 text-sm font-medium ${
                      lxnsNotice.tone === "success"
                        ? "bg-[var(--md-tertiary-container)] text-[var(--md-on-tertiary-container)]"
                        : "bg-[var(--md-error-container)] text-[var(--md-on-error-container)]"
                    }`}
                  >
                    {lxnsNotice.text}
                  </div>
                )}
              </div>
            </div>

            {waterfishConnected && <WaterfishRecordsPreview />}
            {lxnsConnected && <LxnsRecordsPreview />}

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
