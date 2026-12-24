"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type StudentVerificationFormProps = {
  initialAcademicProgram?: string | null;
  initialClassName?: string | null;
};

export default function StudentVerificationForm({
  initialAcademicProgram,
  initialClassName,
}: StudentVerificationFormProps) {
  const router = useRouter();

  const [academicProgram, setAcademicProgram] = useState(
    initialAcademicProgram || ""
  );
  const [className, setClassName] = useState(
    initialClassName && initialClassName !== "鸽小站认证"
      ? initialClassName
      : ""
  );
  const [realName, setRealName] = useState("");
  const [studentId, setStudentId] = useState("");
  const [loading, setLoading] = useState(false);
  const [notice, setNotice] = useState<{
    tone: "success" | "error";
    text: string;
  } | null>(null);

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setNotice(null);

    const trimmedClass = className.trim();
    const trimmedName = realName.trim();
    const trimmedStudentId = studentId.trim();

    if (!academicProgram) {
      setNotice({ tone: "error", text: "请选择你所在的学部。" });
      return;
    }

    if (trimmedClass.length < 1 || trimmedClass.length > 30) {
      setNotice({ tone: "error", text: "请填写 1 至 30 个字符的班级。" });
      return;
    }

    if (trimmedName.length < 2 || trimmedName.length > 80) {
      setNotice({
        tone: "error",
        text: "请填写 2 至 80 个字符的姓名（中文或英文均可）。",
      });
      return;
    }

    if (trimmedStudentId.length < 2 || trimmedStudentId.length > 40) {
      setNotice({ tone: "error", text: "请填写 2 至 40 个字符的学号。" });
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          academicProgram,
          className: trimmedClass,
          realName: trimmedName,
          studentId: trimmedStudentId,
        }),
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? ((await response.json()) as {
            success?: boolean;
            message?: string;
            error?: string;
          })
        : null;

      if (!response.ok || !result?.success) {
        throw new Error(result?.error || "提交失败，请稍后重试。");
      }

      setNotice({
        tone: "success",
        text: result.message || "申请已提交，等待审核通过后学籍状态会自动更新。",
      });
      router.refresh();
    } catch (error) {
      setNotice({
        tone: "error",
        text:
          error instanceof Error ? error.message : "提交失败，请稍后重试。",
      });
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-6 space-y-5">
      <div className="rounded-2xl border border-[var(--md-primary)]/30 bg-[var(--md-primary-container)]/45 p-4">
        <p className="text-xs font-bold tracking-wider text-[var(--md-primary)]">
          🔒 隐私保护承诺
        </p>
        <p className="mt-1.5 text-xs leading-6 text-[var(--md-on-surface)]">
          无需上传证件照片。你填写的姓名与学号受严格隐私保护，
          <strong className="font-bold">保证开发者不会在日常运营中随意调阅或查看</strong>
          （后台默认折叠隐藏敏感信息），且绝不会在排行榜、个人主页或任何公开接口中展示，仅限核验本校学生身份使用。
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <label
            htmlFor="student-program"
            className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]"
          >
            所属学部 <span className="text-[var(--md-error)]">*</span>
          </label>
          <select
            id="student-program"
            required
            value={academicProgram}
            onChange={(event) => setAcademicProgram(event.target.value)}
            className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
          >
            <option value="">请选择所属学部</option>
            <option value="a_level">A-Level</option>
            <option value="ap">AP</option>
            <option value="ib">IB</option>
            <option value="mainland_gaokao">国内普高</option>
          </select>
        </div>

        <div>
          <label
            htmlFor="student-class"
            className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]"
          >
            班级 <span className="text-[var(--md-error)]">*</span>
          </label>
          <input
            id="student-class"
            type="text"
            required
            maxLength={30}
            value={className}
            onChange={(event) => setClassName(event.target.value)}
            className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
            placeholder="例如：G11A"
          />
        </div>
      </div>

      <div>
        <label
          htmlFor="student-real-name"
          className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]"
        >
          姓名（中文或英文均可） <span className="text-[var(--md-error)]">*</span>
        </label>
        <input
          id="student-real-name"
          type="text"
          required
          minLength={2}
          maxLength={80}
          autoComplete="name"
          value={realName}
          onChange={(event) => setRealName(event.target.value)}
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
          placeholder="例如：张三 或 Alex Zhang"
        />
      </div>

      <div>
        <label
          htmlFor="student-id-number"
          className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]"
        >
          学号 <span className="text-[var(--md-error)]">*</span>
        </label>
        <input
          id="student-id-number"
          type="text"
          required
          minLength={2}
          maxLength={40}
          autoComplete="off"
          value={studentId}
          onChange={(event) => setStudentId(event.target.value)}
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
          placeholder="请输入你的学生学号"
        />
      </div>

      {notice && (
        <p
          role="status"
          className={`rounded-2xl p-4 text-sm leading-6 ${
            notice.tone === "success"
              ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
              : "bg-[var(--md-error-container)] text-[var(--md-on-error-container)]"
          }`}
        >
          {notice.text}
        </p>
      )}

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-full bg-[var(--md-primary)] px-6 py-3.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-60"
      >
        {loading ? "正在提交…" : "提交学籍认证申请"}
      </button>
    </form>
  );
}
