"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Props = {
  verificationId: string;
};

export default function StudentVerificationReviewActions({
  verificationId,
}: Props) {
  const router = useRouter();
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function review(decision: "verified" | "rejected") {
    const reason = note.trim();

    if (decision === "rejected" && !reason) {
      setMessage("驳回申请时请填写原因。");
      return;
    }

    const actionName = decision === "verified" ? "通过" : "驳回";

    if (!window.confirm(`确定${actionName}这份学籍申请吗？`)) {
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const supabase = createClient();

      const { data, error } = await supabase.rpc(
        "review_student_verification",
        {
          p_request_id: verificationId,
          p_decision: decision,
          p_reviewer_note: reason || null,
        }
      );

      if (error || !data?.success) {
        throw new Error(
          error?.message || "审核未完成，请确认申请仍待审核且你有管理员权限。"
        );
      }

      setMessage(
        decision === "verified"
          ? "学籍认证已通过。"
          : "申请已驳回，学生可以根据原因重新提交申请。"
      );

      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error ? error.message : "审核失败，请稍后重试。"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-5 border-t border-[var(--md-outline-variant)]/40 pt-5">
      <label
        htmlFor={"verification-note-" + verificationId}
        className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]"
      >
        驳回原因（驳回时必填）
      </label>

      <textarea
        id={"verification-note-" + verificationId}
        value={note}
        onChange={(event) => setNote(event.target.value)}
        maxLength={1000}
        rows={2}
        disabled={loading}
        placeholder="如需驳回，请填写原因（例如：班级或学号格式有误）。"
        className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-low)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20 disabled:opacity-60"
      />

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => review("verified")}
          disabled={loading}
          className="rounded-full bg-[var(--md-primary)] px-6 py-2.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-50"
        >
          {loading ? "处理中…" : "通过学籍认证"}
        </button>

        <button
          type="button"
          onClick={() => review("rejected")}
          disabled={loading}
          className="rounded-full border border-[var(--md-error)] bg-transparent px-6 py-2.5 text-sm font-bold text-[var(--md-error)] transition hover:bg-[var(--md-error-container)] hover:text-[var(--md-on-error-container)] disabled:cursor-wait disabled:opacity-50"
        >
          驳回并说明原因
        </button>
      </div>

      {message && (
        <p
          role="status"
          className="mt-4 rounded-2xl bg-[var(--md-secondary-container)] p-4 text-sm leading-6 text-[var(--md-on-secondary-container)]"
        >
          {message}
        </p>
      )}
    </div>
  );
}
