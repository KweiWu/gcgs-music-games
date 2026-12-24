"use client";

import { useState } from "react";

type AdminVerificationDetailProps = {
  program: string;
  className: string;
  realName: string;
  studentId: string;
  createdAtText: string;
};

export default function AdminVerificationDetail({
  program,
  className,
  realName,
  studentId,
  createdAtText,
}: AdminVerificationDetailProps) {
  const [revealed, setRevealed] = useState(false);

  return (
    <div className="rounded-2xl bg-[var(--md-surface-container-low)] p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs font-semibold text-[var(--md-on-surface-variant)]">
          隐私保护：姓名与学号默认隐藏，仅在需要核对时展开
        </span>
        <button
          type="button"
          onClick={() => setRevealed((prev) => !prev)}
          className="rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-3 py-1 text-xs font-bold text-[var(--md-primary)] transition hover:bg-[var(--md-primary-container)]/40"
        >
          {revealed ? "隐藏敏感信息" : "点击展开核验信息"}
        </button>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div>
          <p className="text-xs text-[var(--md-on-surface-variant)]">所属学部</p>
          <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
            {program}
          </p>
        </div>

        <div>
          <p className="text-xs text-[var(--md-on-surface-variant)]">班级</p>
          <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
            {className}
          </p>
        </div>

        <div>
          <p className="text-xs text-[var(--md-on-surface-variant)]">姓名</p>
          <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
            {revealed ? realName : "••••••（已隐藏）"}
          </p>
        </div>

        <div>
          <p className="text-xs text-[var(--md-on-surface-variant)]">学号</p>
          <p className="mt-1 font-semibold text-[var(--md-on-surface)]">
            {revealed ? studentId : "••••••••（已隐藏）"}
          </p>
        </div>

        <div className="sm:col-span-2">
          <p className="text-xs text-[var(--md-on-surface-variant)]">提交时间</p>
          <p className="mt-1 text-sm font-medium text-[var(--md-on-surface)]">
            {createdAtText}
          </p>
        </div>
      </div>
    </div>
  );
}
