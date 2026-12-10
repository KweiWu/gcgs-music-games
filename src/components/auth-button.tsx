
"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type AuthButtonProps = {
  user: {
    id: string;
    email?: string;
  } | null;
  displayName: string | null;
  avatarUrl?: string | null;
};

export default function AuthButton({
  user,
  displayName,
  avatarUrl,
}: AuthButtonProps) {
  const router = useRouter();

  async function handleLogout() {
    const supabase = createClient();
    await supabase.auth.signOut();
    router.refresh();
  }

  if (!user) {
    return (
      <div className="flex items-center gap-2.5">
        <Link
          href="/login"
          className="rounded-full border border-[var(--md-outline-variant)] px-5 py-2 text-sm font-semibold text-[var(--md-primary)] transition hover:bg-[var(--md-surface-container-high)]"
        >
          登录
        </Link>

        <Link
          href="/register"
          className="rounded-full bg-[var(--md-primary)] px-5 py-2 text-sm font-semibold text-[var(--md-on-primary)] transition hover:brightness-110"
        >
          注册
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-2.5">
      <Link
        href="/profile"
        className="flex items-center gap-2 rounded-full bg-[var(--md-secondary-container)] py-1 pl-1 pr-4 text-sm font-bold text-[var(--md-on-secondary-container)] transition hover:brightness-95"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt="玩家头像"
            className="h-8 w-8 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-8 w-8 items-center justify-center rounded-full bg-[var(--md-primary-container)] text-base">
            🎮
          </span>
        )}

        <span className="max-w-36 truncate">
          {displayName || user.email || "玩家"}
        </span>
      </Link>

      <button
        onClick={handleLogout}
        className="rounded-full border border-[var(--md-outline-variant)] px-4 py-2 text-sm font-semibold text-[var(--md-on-surface-variant)] transition hover:bg-[var(--md-surface-container-high)]"
      >
        退出登录
      </button>
    </div>
  );
}
