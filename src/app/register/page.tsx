
"use client";

import Link from "next/link";
import { useState } from "react";

export default function RegisterPage() {
  const [nickname, setNickname] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [className, setClassName] = useState("");
  const [academicProgram, setAcademicProgram] = useState("");
  const [campusAnswer, setCampusAnswer] = useState("");
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);
  const [loading, setLoading] = useState(false);

  async function handleRegister(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();

    setMessage("");
    setSuccess(false);

    if (password.length < 8) {
      setMessage("密码至少需要 8 位字符。");
      return;
    }

    if (password !== confirmPassword) {
      setMessage("两次输入的密码不一致。");
      return;
    }

    if (!className.trim()) {
      setMessage("请填写你的班级。");
      return;
    }

    if (!academicProgram) {
      setMessage("请选择你的课程项目。");
      return;
    }

    if (!campusAnswer.trim()) {
      setMessage("请回答校园问题。");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/register", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          nickname,
          email,
          password,
          class_name: className.trim(),
          academic_program: academicProgram,
          campusAnswer,
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        console.error("注册错误详情：", result);
        setMessage(result.error || "注册失败，请重试。");
        return;
      }

      setSuccess(true);
      setMessage("注册成功！现在可以使用邮箱和密码登录了。");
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
              JOIN THE CAMPUS
            </p>

            <h1 className="mt-2 text-3xl font-black text-[var(--md-on-surface)]">
              创建学生账号
            </h1>

            <p className="mt-2 text-sm text-[var(--md-on-surface-variant)]">
              加入校园音游社区，记录你的每一次进步。
            </p>
          </div>

          <form onSubmit={handleRegister} className="mt-8 space-y-5">
            <div>
              <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                昵称
              </label>
              <input
                required
                maxLength={30}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="输入你想使用的昵称"
                className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3.5 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                邮箱
              </label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="输入你的邮箱地址"
                className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3.5 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                班级
              </label>
              <input
                required
                maxLength={30}
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="例如：G11A"
                className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3.5 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                课程项目
              </label>
              <select
                required
                value={academicProgram}
                onChange={(e) => setAcademicProgram(e.target.value)}
                className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3.5 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
              >
                <option value="">请选择你的课程项目</option>
                <option value="a_level">A-Level</option>
                <option value="ap">AP</option>
                <option value="ib">IB</option>
                <option value="mainland_gaokao">国内普高</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                密码
              </label>
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="至少 8 位字符"
                className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3.5 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
              />
            </div>

            <div>
              <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
                确认密码
              </label>
              <input
                required
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="再次输入密码"
                className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3.5 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
              />
            </div>

            <div className="rounded-[20px] bg-[var(--md-surface-container-high)] p-5">
              <p className="text-xs font-bold tracking-widest text-[var(--md-primary)]">
                CAMPUS VERIFICATION
              </p>

              <label className="mt-3 block text-sm font-bold text-[var(--md-on-surface)]">
                我们学校里的那座山叫什么名字？
              </label>

              <input
                required
                value={campusAnswer}
                onChange={(e) => setCampusAnswer(e.target.value)}
                placeholder="请输入山的名称"
                className="mt-3 w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm outline-none transition focus:border-[var(--md-primary)]"
              />

              <p className="mt-2 text-xs text-[var(--md-on-surface-variant)]">
                请填写正确的校园问题答案。
              </p>
            </div>

            {message && (
              <p
                className={`rounded-2xl p-4 text-sm leading-6 ${
                  success
                    ? "bg-emerald-100 text-emerald-900"
                    : "bg-[var(--md-error-container)] text-[var(--md-on-error-container)]"
                }`}
              >
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || success}
              className="w-full rounded-full bg-[var(--md-primary)] py-3.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110 disabled:opacity-60"
            >
              {loading ? "正在创建账号..." : success ? "注册成功" : "创建账号"}
            </button>
          </form>

          <div className="mt-6 rounded-2xl bg-[var(--md-secondary-container)]/70 p-4 text-xs leading-6 text-[var(--md-on-secondary-container)]">
            注册成功后即可使用邮箱和密码登录。校园问题用于校园准入，但不能单独证明学生身份。
          </div>

          <p className="mt-7 text-center text-sm text-[var(--md-on-surface-variant)]">
            已经有账号？
            <Link
              href="/login"
              className="ml-1 font-bold text-[var(--md-primary)] hover:underline"
            >
              立即登录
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
