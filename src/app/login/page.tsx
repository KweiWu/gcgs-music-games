
"use client";

import Link from "next/link";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export default function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);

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

      window.location.href = "/";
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

            {message && (
              <p className="rounded-2xl bg-[var(--md-error-container)] p-4 text-sm font-medium text-[var(--md-on-error-container)]">
                {message}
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
