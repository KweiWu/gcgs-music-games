"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

type ProviderDisconnectButtonProps = {
  provider: "waterfish" | "lxns" | "gexzh";
  providerLabel: string;
};

export default function ProviderDisconnectButton({
  provider,
  providerLabel,
}: ProviderDisconnectButtonProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleDisconnect() {
    if (loading) return;
    const confirmed = window.confirm(
      `确定要解除${providerLabel}的绑定吗？解除后将删除已保存的授权凭据，后续需要重新授权才能读取成绩。`
    );
    if (!confirmed) return;

    setLoading(true);
    setError("");

    try {
      const response = await fetch("/api/auth/providers/disconnect", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ provider }),
      });

      const contentType = response.headers.get("content-type") || "";
      const result = contentType.includes("application/json")
        ? ((await response.json()) as { success?: boolean; error?: string })
        : null;

      if (!response.ok || !result?.success) {
        throw new Error(result?.error || "解除绑定失败，请稍后重试。");
      }

      router.refresh();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "解除绑定失败，请稍后重试。"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="inline-flex flex-col items-end">
      <button
        type="button"
        onClick={handleDisconnect}
        disabled={loading}
        className="inline-flex rounded-full border border-[var(--md-outline-variant)] bg-transparent px-4 py-2.5 text-sm font-bold text-[var(--md-on-surface-variant)] transition hover:border-[var(--md-error)] hover:text-[var(--md-error)] disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? "解绑中..." : "解绑"}
      </button>
      {error && (
        <p className="mt-1 text-xs text-[var(--md-error)]">{error}</p>
      )}
    </div>
  );
}
