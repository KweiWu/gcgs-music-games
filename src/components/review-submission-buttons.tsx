
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type Props = {
  submissionId: string;
};

export default function ReviewSubmissionButtons({
  submissionId,
}: Props) {
  const router = useRouter();

  const [reviewNote, setReviewNote] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function review(decision: "approve" | "reject") {
    const actionName = decision === "approve" ? "通过" : "拒绝";

    const confirmed = window.confirm(
      `确定要${actionName}这条成绩吗？`
    );

    if (!confirmed) return;

    setLoading(true);
    setMessage("");

    try {
      const supabase = createClient();

      const {
        data: { user },
        error: authError,
      } = await supabase.auth.getUser();

      if (authError || !user) {
        throw new Error("登录状态已失效，请重新登录。");
      }

      const { data, error } = await supabase.rpc(
        "review_score_submission",
        {
          p_submission_id: submissionId,
          p_decision: decision,
          p_review_note: reviewNote.trim() || null,
        }
      );

      if (error) {
        throw new Error(error.message);
      }

      if (!data?.success) {
        throw new Error("审核操作没有成功完成。");
      }

      setMessage(
        decision === "approve"
          ? "成绩已通过审核，已写入排行榜！"
          : "成绩已拒绝。"
      );

      router.refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "审核时发生未知错误。"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-6 border-t border-cyan-100 pt-5">
      <label className="mb-2 block text-sm font-semibold text-slate-700">
        审核备注（选填）
      </label>

      <textarea
        value={reviewNote}
        onChange={(event) => setReviewNote(event.target.value)}
        placeholder="例如：截图清晰，成绩资料正确。"
        rows={3}
        disabled={loading}
        className="w-full rounded-xl border border-cyan-100 bg-cyan-50/40 px-4 py-3 text-sm text-slate-700 outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-100 disabled:opacity-60"
      />

      <div className="mt-4 flex flex-wrap gap-3">
        <button
          type="button"
          onClick={() => review("approve")}
          disabled={loading}
          className="rounded-xl bg-cyan-600 px-6 py-3 text-sm font-semibold text-white transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "处理中..." : "通过审核"}
        </button>

        <button
          type="button"
          onClick={() => review("reject")}
          disabled={loading}
          className="rounded-xl border border-red-200 bg-white px-6 py-3 text-sm font-semibold text-red-600 transition hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {loading ? "处理中..." : "拒绝成绩"}
        </button>
      </div>

      {message && (
        <p className="mt-4 rounded-xl bg-cyan-50 p-4 text-sm text-slate-700">
          {message}
        </p>
      )}
    </div>
  );
}
