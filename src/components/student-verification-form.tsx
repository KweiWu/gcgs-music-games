
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

export default function StudentVerificationForm() {
  const router = useRouter();

  const [realName, setRealName] = useState("");
  const [cardNumber, setCardNumber] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();
    setMessage("");

    const name = realName.trim();
    const card = cardNumber.trim();

    if (name.length < 2 || name.length > 80) {
      setMessage("请填写 2 至 80 个字符的真实姓名。");
      return;
    }

    if (card.length < 4 || card.length > 40) {
      setMessage("请填写 4 至 40 个字符的校园卡卡号。");
      return;
    }

    setLoading(true);

    try {
      const supabase = createClient();

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("登录状态已失效，请重新登录。");
      }

      const { data: profile, error: profileError } =
        await supabase
          .from("profiles")
          .select(
            "class_name, account_status, student_verification_status"
          )
          .eq("user_id", user.id)
          .single();

      if (profileError || !profile) {
        throw new Error("无法读取个人资料，请稍后重试。");
      }

      if (profile.account_status !== "active") {
        throw new Error("当前账号不可提交学籍认证申请。");
      }

      if (profile.student_verification_status === "verified") {
        throw new Error("你的学籍已经认证通过。");
      }

      const studentClass = profile.class_name?.trim();

      if (!studentClass) {
        throw new Error("个人资料中没有班级信息，请先完善个人资料。");
      }

      const { data: existingRequests, error: requestCheckError } =
        await supabase
          .from("student_verification_requests")
          .select("id")
          .eq("user_id", user.id)
          .eq("status", "pending")
          .limit(1);

      if (requestCheckError) {
        throw new Error("无法检查现有申请，请稍后重试。");
      }

      if (existingRequests && existingRequests.length > 0) {
        throw new Error("你已有一份待审核申请，请等待管理员处理。");
      }

      const applicantNote = [
        `真实姓名：${name}`,
        `班级：${studentClass}`,
        `校园卡卡号：${card}`,
      ].join("\n");

      const { error: insertError } = await supabase
        .from("student_verification_requests")
        .insert({
          user_id: user.id,
          applicant_note: applicantNote,
          status: "pending",
        });

      if (insertError) {
        throw new Error("申请提交失败，请稍后重试。");
      }

      setMessage("申请已提交，管理员核验通过后学籍状态会更新。");
      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "提交失败，请稍后重试。"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form
      onSubmit={handleSubmit}
      className="mt-6 space-y-5"
    >
      <div>
        <label
          htmlFor="student-real-name"
          className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]"
        >
          真实姓名 <span className="text-[var(--md-error)]">*</span>
        </label>

        <input
          id="student-real-name"
          type="text"
          required
          maxLength={80}
          autoComplete="name"
          value={realName}
          onChange={(event) => setRealName(event.target.value)}
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
          placeholder="与校园卡上的姓名一致"
        />
      </div>

      <div>
        <p className="mb-2 text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
          班级
        </p>

        <p className="rounded-2xl bg-[var(--md-secondary-container)]/60 px-4 py-3 text-sm text-[var(--md-on-secondary-container)]">
          班级将使用注册时填写的个人资料，不需要重复填写。
        </p>
      </div>

      <div>
        <label
          htmlFor="student-card-number"
          className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]"
        >
          校园卡卡号 <span className="text-[var(--md-error)]">*</span>
        </label>

        <input
          id="student-card-number"
          type="text"
          required
          minLength={4}
          maxLength={40}
          autoComplete="off"
          value={cardNumber}
          onChange={(event) => setCardNumber(event.target.value)}
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
          placeholder="请输入校园卡上的卡号"
        />

        <p className="mt-2 text-xs leading-5 text-[var(--md-on-surface-variant)]">
          请仔细核对卡号，确保填写准确。
        </p>
      </div>

      <div className="rounded-2xl bg-[var(--md-surface-container-high)] p-4 text-xs leading-6 text-[var(--md-on-surface-variant)]">
        真实姓名、班级和校园卡卡号仅用于学籍人工核验，不会公开显示。
      </div>

      {message && (
        <p
          role="status"
          className="rounded-2xl bg-[var(--md-primary-container)]/60 p-4 text-sm leading-6 text-[var(--md-on-primary-container)]"
        >
          {message}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-cyan-600 px-6 py-3.5 text-sm font-semibold text-white transition hover:bg-cyan-700 disabled:cursor-wait disabled:opacity-60"
      >
        {loading ? "正在提交…" : "提交学籍认证申请"}
      </button>
    </form>
  );
}
