"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { createClient } from "@/lib/supabase/client";

const GEXZH_LOGIN_ERRORS: Record<string, string> = {
  denied: "你取消了鸽小站授权登录。",
  missing_config:
    "鸽小站登录应用正在审核接入中，暂未开放，请先使用邮箱登录或注册。",
  oauth_error: "鸽小站登录失败，请稍后重试。",
};

function subscribeNoop() {
  return () => {};
}

function getGexzhQueryState(): string {
  if (typeof window === "undefined") return "|/";
  const params = new URLSearchParams(window.location.search);
  const status = params.get("gexzh");
  const err = (status && GEXZH_LOGIN_ERRORS[status]) || "";
  const rawReturnTo = params.get("returnTo") || "/";
  const safeReturnTo =
    rawReturnTo.startsWith("/") && !rawReturnTo.startsWith("//")
      ? rawReturnTo
      : "/";
  return `${err}|${safeReturnTo}`;
}

function getServerGexzhQueryState(): string {
  return "|/";
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

  const queryState = useSyncExternalStore(
    subscribeNoop,
    getGexzhQueryState,
    getServerGexzhQueryState
  );
  const sepIndex = queryState.indexOf("|");
  const queryError = queryState.slice(0, sepIndex);
  const returnTo = queryState.slice(sepIndex + 1) || "/";

  const displayedMessage = message || queryError;

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setMessage("");
    setLoading(true);

    try {
      const supabase = createClient();

      const { error } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      });

      if (error) {
        console.error("Supabase login error:", error);
        setMessage(
          `登录失败：${error.message}（${error.code || error.status || "未知错误"}）`
        );
        return;
      }

      router.push(returnTo);
      router.refresh();
    } catch {
      setMessage("无法连接服务器，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[var(--md-surface)] px-6 py-12 text-[var(--md-on-surface)]">
      <div className="mx-auto max-w-md">
        <Link
          href="/"
          className="inline-flex items-center gap-2 rounded-full bg-[var(--md-surface-container-high)] px-4 py-2 text-sm font-bold text-[var(--md-primary)] transition hover:bg-[var(--md-secondary-container)]"
        >
          ♪ CAMPUS ARCADE
        </Link>

        <div className="mt-8 rounded-[28px] bg-[var(--md-surface-container-low)] p-8">
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-[20px] bg-[var(--md-primary-container)] text-3xl text-[var(--md-on-primary-container)]">
              🎮
            </div>

            <p className="mt-5 text-xs font-bold tracking-[0.2em] text-[var(--md-primary)]">
              WELCOME BACK
            </p>

            <h1 className="mt-2 text-3xl font-black text-[var(--md-on-surface)]">
              欢迎回来
            </h1>

            <p className="mt-2 text-sm text-[var(--md-on-surface-variant)]">
              登录 CAMPUS ARCADE，查看校园音游排名。
            </p>
          </div>

          <form onSubmit={handleLogin} className="mt-8 space-y-5">
            <div>
              <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                邮箱
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="输入注册时使用的邮箱"
                className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3.5 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                密码
              </label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="输入你的密码"
                className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3.5 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
              />
            </div>

            {displayedMessage && (
              <p className="rounded-2xl bg-[var(--md-error-container)] p-4 text-sm font-medium text-[var(--md-on-error-container)]">
                {displayedMessage}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-full bg-[var(--md-primary)] py-3.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110 disabled:opacity-60"
            >
              {loading ? "正在登录..." : "登录"}
            </button>
          </form>

          <div className="my-6 flex items-center gap-3">
            <div className="h-px flex-1 bg-[var(--md-outline-variant)]/50" />
            <span className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
              或快捷登录
            </span>
            <div className="h-px flex-1 bg-[var(--md-outline-variant)]/50" />
          </div>

          <a
            href={`/api/auth/gexzh/connect?mode=login&returnTo=${encodeURIComponent(returnTo)}`}
            className="flex w-full items-center justify-center gap-2 rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] py-3.5 text-sm font-bold text-[var(--md-on-surface)] transition hover:border-[var(--md-primary)] hover:bg-[var(--md-primary-container)]/35"
          >
            <span>🕊️</span>
            <span>使用鸽小站登录（免学籍认证）</span>
          </a>

          <p className="mt-2.5 text-center text-xs text-[var(--md-on-surface-variant)]">
            首次登录自动建号并免学籍认证；已有邮箱账号请先登录后在个人资料页绑定。
          </p>

          <p className="mt-7 text-center text-sm text-[var(--md-on-surface-variant)]">
            还没有账号？
            <Link
              href="/register"
              className="ml-1 font-bold text-[var(--md-primary)] hover:underline"
            >
              立即注册
            </Link>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-[var(--md-on-surface-variant)]">
          CAMPUS ARCADE · PLAY TOGETHER
        </p>
      </div>
    </main>
  );
}
