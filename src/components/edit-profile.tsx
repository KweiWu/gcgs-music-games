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
    if (trimmedNickname.length < 2 || trimmedNickname.length > 30) {
      setMessage("昵称长度需在 2 到 30 个字符之间。");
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

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? ((await response.json()) as { error?: string })
        : null;

      if (!response.ok) {
        setMessage(result?.error || "保存失败，请稍后重试。");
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
    <form
      onSubmit={handleSubmit}
      className="mt-8 border-t border-[var(--md-outline-variant)]/40 pt-6"
    >
      <h2 className="text-lg font-bold text-[var(--md-on-surface)]">
        编辑个人资料
      </h2>

      <label
        htmlFor="profile-nickname"
        className="mt-4 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]"
      >
        昵称
      </label>
      <input
        id="profile-nickname"
        type="text"
        value={nickname}
        onChange={(e) => setNickname(e.target.value)}
        minLength={2}
        maxLength={30}
        required
        className="mt-2 w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
        placeholder="输入昵称"
      />
      <p className="mt-2 text-xs text-[var(--md-on-surface-variant)]">
        班级由学籍认证审核确认；是否在排行榜显示由你单独控制。
      </p>

      <button
        type="submit"
        disabled={loading}
        className="mt-4 rounded-full bg-[var(--md-primary)] px-6 py-2.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-50"
      >
        {loading ? "保存中..." : "保存资料"}
      </button>

      {message && (
        <p role="status" className="mt-3 text-sm font-medium text-[var(--md-primary)]">
          {message}
        </p>
      )}
    </form>
  );
}