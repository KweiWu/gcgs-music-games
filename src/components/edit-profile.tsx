"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type EditProfileProps = {
  initialNickname: string;
};

export default function EditProfile({ initialNickname }: EditProfileProps) {
  const [nickname, setNickname] = useState(initialNickname);
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");

    const trimmedNickname = nickname.trim();
    if (!trimmedNickname || trimmedNickname.length > 30) {
      setMessage("昵称不能为空，且不能超过 30 个字符。");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/profile", {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ nickname: trimmedNickname }),
      });

      const result = await response.json();

      if (!response.ok) {
        setMessage(result.error || "保存失败，请稍后重试。");
        return;
      }

      setMessage("昵称保存成功！");
      router.refresh();
    } catch {
      setMessage("无法连接服务器，请稍后重试。");
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="mt-8 border-t border-[#E4F3F4] pt-6">
      <h2 className="text-lg font-bold">编辑个人资料</h2>

      <label
        htmlFor="profile-nickname"
        className="mt-4 block text-sm font-medium text-[#7899A1]"
      >
        昵称
      </label>
      <input
        id="profile-nickname"
        type="text"
        value={nickname}
        onChange={(e) => setNickname(e.target.value)}
        maxLength={30}
        required
        className="mt-2 w-full rounded-xl border border-[#CDE9EC] bg-[#F8FDFD] px-4 py-3 outline-none transition focus:border-[#19BCD0] focus:ring-2 focus:ring-[#19BCD0]/20"
        placeholder="输入昵称"
      />
      <p className="mt-2 text-xs text-[#7899A1]">
        班级由学籍认证审核确认；是否在排行榜显示由你单独控制。
      </p>

      <button
        type="submit"
        disabled={loading}
        className="mt-4 rounded-full bg-[#19BCD0] px-6 py-3 font-semibold text-white transition hover:bg-[#109DB5] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? "保存中..." : "保存资料"}
      </button>

      {message && (
        <p role="status" className="mt-3 text-sm font-medium text-[#168FA5]">
          {message}
        </p>
      )}
    </form>
  );
}