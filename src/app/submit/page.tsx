
import Link from "next/link";
import { connection } from "next/server";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import ScoreSubmissionForm from "@/components/score-submission-form";
import ProviderScoreQuickSync from "@/components/provider-score-quick-sync";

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

  let waterfishConnected = false;
  let lxnsConnected = false;

  try {
    const admin = createAdminClient();
    const { data: connections } = await admin
      .from("provider_connections")
      .select("provider")
      .eq("user_id", user.id)
      .in("provider", ["waterfish", "lxns"]);

    const providers = new Set((connections ?? []).map((row) => row.provider));
    waterfishConnected = providers.has("waterfish");
    lxnsConnected = providers.has("lxns");
  } catch {
    // Ignore lookup failure so manual submission still works.
  }

  return (
    <main className="min-h-screen bg-[var(--md-surface)] px-5 py-12 text-[var(--md-on-surface)]">
      <div className="mx-auto max-w-3xl">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-semibold text-[var(--md-primary)] transition hover:bg-[var(--md-secondary-container)]"
        >
          ← 返回首页
        </Link>

        <div className="mt-8 rounded-[28px] bg-[var(--md-surface-container-low)] p-6 sm:p-10">
          <div className="mb-8">
            <span className="inline-block rounded-full bg-[var(--md-primary-container)] px-4 py-1.5 text-xs font-bold tracking-wider text-[var(--md-on-primary-container)]">
              CAMPUS ARCADE
            </span>

            <h1 className="mt-5 text-3xl font-black tracking-tight text-[var(--md-on-surface)]">
              提交游戏成绩
            </h1>

            <p className="mt-2.5 text-sm leading-6 text-[var(--md-on-surface-variant)]">
              可直接从已绑定的水鱼或落雪查分器一键同步上榜，也可以上传成绩截图等待人工审核。
            </p>
          </div>

          <ProviderScoreQuickSync
            waterfishConnected={waterfishConnected}
            lxnsConnected={lxnsConnected}
          />

          <div className="mb-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-[var(--md-outline-variant)]/50" />
            <span className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
              或手动上传截图
            </span>
            <div className="h-px flex-1 bg-[var(--md-outline-variant)]/50" />
          </div>

          <ScoreSubmissionForm />
        </div>

        <p className="mt-6 text-center text-xs text-[var(--md-on-surface-variant)]">
          CAMPUS ARCADE · 全校音游排名
        </p>
      </div>
    </main>
  );
}
