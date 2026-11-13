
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
              JOIN THE CAMPUS
            </p>

            <h1 className="mt-3 text-3xl font-black text-[#285968]">
              创建学生账号
            </h1>

            <p className="mt-3 text-sm text-[#8AA9B1]">
              加入校园音游社区，记录你的每一次进步。
            </p>
          </div>

          <form onSubmit={handleRegister} className="mt-8 space-y-5">
            <div>
              <label className="mb-2 block text-sm font-bold">昵称</label>
              <input
                required
                maxLength={30}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="输入你想使用的昵称"
                className="w-full rounded-xl border border-[#DCECEF] bg-[#F8FDFD] px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">邮箱</label>
              <input
                required
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="输入你的邮箱地址"
                className="w-full rounded-xl border border-[#DCECEF] bg-[#F8FDFD] px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">班级</label>
              <input
                required
                maxLength={30}
                value={className}
                onChange={(e) => setClassName(e.target.value)}
                placeholder="例如：G11A"
                className="w-full rounded-xl border border-[#DCECEF] bg-[#F8FDFD] px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">课程项目</label>
              <select
                required
                value={academicProgram}
                onChange={(e) => setAcademicProgram(e.target.value)}
                className="w-full rounded-xl border border-[#DCECEF] bg-[#F8FDFD] px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              >
                <option value="">请选择你的课程项目</option>
                <option value="a_level">A-Level</option>
                <option value="ap">AP</option>
                <option value="ib">IB</option>
                <option value="mainland_gaokao">国内普高</option>
              </select>
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">密码</label>
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="至少 8 位字符"
                className="w-full rounded-xl border border-[#DCECEF] bg-[#F8FDFD] px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              />
            </div>

            <div>
              <label className="mb-2 block text-sm font-bold">确认密码</label>
              <input
                required
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="再次输入密码"
                className="w-full rounded-xl border border-[#DCECEF] bg-[#F8FDFD] px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              />
            </div>

            <div className="rounded-2xl border border-[#DCEFF2] bg-[#F8FDFD] p-5">
              <p className="text-xs font-bold tracking-widest text-[#19AFC3]">
                CAMPUS VERIFICATION
              </p>

              <label className="mt-3 block text-sm font-bold">
                我们学校里的那座山叫什么名字？
              </label>

              <input
                required
                value={campusAnswer}
                onChange={(e) => setCampusAnswer(e.target.value)}
                placeholder="请输入山的名称"
                className="mt-3 w-full rounded-xl border border-[#DCECEF] bg-white px-4 py-3 text-sm outline-none focus:border-[#19BCD0]"
              />

              <p className="mt-2 text-xs text-[#8AA9B1]">
                请填写正确的校园问题答案。
              </p>
            </div>

            {message && (
              <p
                className={`rounded-xl p-4 text-sm leading-6 ${
                  success
                    ? "bg-[#E8FAF2] text-[#267A58]"
                    : "bg-[#EFFBFC] text-[#477783]"
                }`}
              >
                {message}
              </p>
            )}

            <button
              type="submit"
              disabled={loading || success}
              className="w-full rounded-xl bg-[#19BCD0] py-3.5 text-sm font-bold text-white shadow-sm transition hover:bg-[#109DB5] disabled:opacity-60"
            >
              {loading ? "正在创建账号..." : success ? "注册成功" : "创建账号"}
            </button>
          </form>

          <div className="mt-6 rounded-xl bg-[#EFFBFC] p-4 text-xs leading-6 text-[#638792]">
            注册成功后即可使用邮箱和密码登录。校园问题用于校园准入，但不能单独证明学生身份。
          </div>

          <p className="mt-7 text-center text-sm text-[#8AA9B1]">
            已经有账号？
            <Link
              href="/login"
              className="ml-1 font-bold text-[#159EB3] hover:underline"
            >
              立即登录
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
