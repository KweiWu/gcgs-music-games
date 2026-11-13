
"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type Props = {
  userId: string;
  initialValue: boolean;
};

export default function ClassVisibilityToggle({
  userId,
  initialValue,
}: Props) {
  const [isPublic, setIsPublic] = useState(initialValue);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function handleChange() {
    if (loading) return;

    const nextValue = !isPublic;

    setLoading(true);
    setMessage("");

    try {
      const supabase = createClient();

      const { error } = await supabase
        .from("profiles")
        .update({
          class_public: nextValue,
        })
        .eq("id", userId);

      if (error) {
        throw error;
      }

      setIsPublic(nextValue);
      setMessage(
        nextValue
          ? "班级已设置为公开显示。"
          : "班级已隐藏。"
      );
    } catch (error) {
      setMessage(
        error instanceof Error
          ? `保存失败：${error.message}`
          : "保存失败，请稍后重试。"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="mt-6 rounded-2xl border border-[#D5F0F2] bg-[#F0FBFC] p-5">
      <div className="flex items-center justify-between gap-4">
        <div>
          <p className="font-bold text-[#28505B]">
            公开显示我的班级
          </p>

          <p className="mt-1 text-xs leading-5 text-[#7899A1]">
            开启后，其他学生可以在排行榜看到你的班级。
          </p>
        </div>

        <button
          type="button"
          role="switch"
          aria-checked={isPublic}
          onClick={handleChange}
          disabled={loading}
          className={`relative h-7 w-12 shrink-0 rounded-full transition ${
            isPublic ? "bg-[#19AFC2]" : "bg-slate-300"
          } ${loading ? "cursor-wait opacity-60" : ""}`}
        >
          <span
            className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${
              isPublic ? "left-6" : "left-1"
            }`}
          />
        </button>
      </div>

      <p className="mt-3 text-xs text-[#7899A1]">
        当前状态：{isPublic ? "公开显示" : "隐藏班级"}
      </p>

      {message && (
        <p className="mt-3 text-sm text-[#168FA5]">
          {message}
        </p>
      )}
    </div>
  );
}
