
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
    <main className="min-h-screen bg-[#F2FBFC] px-6 py-12 text-[#244B59]">
      <div className="mx-auto max-w-md">
        <Link href="/" className="text-lg font-black text-[#168FA5]">
          ♪ CAMPUS ARCADE
        </Link>

        <div className="mt-10 rounded-3xl border border-[#DDEFF2] bg-white p-8 shadow-sm">
          <div className="text-center">
            <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-[#DDF8FA] text-3xl">
              🎮
            </div>

            <p className="mt-6 text-xs font-bold tracking-[0.2em] text-[#19AFC3]">
              WELCOME BACK
            </p>

            <h1 className="mt-3 text-3xl font-black text-[#285968]">
              欢迎回来
            </h1>

            <p className="mt-3 text-sm text-[#8AA9B1]">
              登录 CAMPUS ARCADE，查看校园音游排名。
            </p>
          </div>

          <form onSubmit={handleLogin} className="mt-8 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-bold">邮箱</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="输入注册时使用的邮箱"
                className="w-full rounded-xl border border-[#DCECEF] bg-[#F8FDFD] px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">密码</label>
              <input
                required
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="输入你的密码"
                className="w-full rounded-xl border border-[#DCECEF] bg-[#F8FDFD] px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              />
            </div>

            {message && (
              <p className="rounded-xl bg-[#FFF1F0] p-4 text-sm text-[#B85C55]">
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-xl bg-[#19BCD0] py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#109DB5] disabled:opacity-60"
            >
              {loading ? "正在登录..." : "登录"}
            </button>
          </form>

          <p className="mt-7 text-center text-sm text-[#8AA9B1]">
            还没有账号？
            <Link
              href="/register"
              className="ml-1 font-bold text-[#159EB3] hover:underline"
            >
              立即注册
            </Link>
          </p>
        </div>

        <p className="mt-6 text-center text-xs text-[#A3BEC4]">
          CAMPUS ARCADE · PLAY TOGETHER
        </p>
      </div>
    </main>
  );
}
