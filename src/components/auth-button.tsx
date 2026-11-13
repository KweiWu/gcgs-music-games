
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
      <div className="flex items-center gap-3">
        <Link
          href="/login"
          className="rounded-full border border-[#BDE8ED] px-5 py-2.5 text-sm font-semibold text-[#168FA5] transition hover:bg-[#EAF9FA]"
        >
          登录
        </Link>

        <Link
          href="/register"
          className="rounded-full bg-[#19BCD0] px-5 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#109DB5]"
        >
          注册
        </Link>
      </div>
    );
  }

  return (
    <div className="flex items-center gap-3">
      <Link
        href="/profile"
        className="flex items-center gap-2 rounded-full bg-[#E7F9FA] py-1.5 pl-1.5 pr-4 text-sm font-bold text-[#168FA5] transition hover:bg-[#D8F4F6]"
      >
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt="玩家头像"
            className="h-9 w-9 rounded-full object-cover"
          />
        ) : (
          <span className="flex h-9 w-9 items-center justify-center rounded-full bg-[#C8F0F3] text-lg">
            🎮
          </span>
        )}

        <span className="max-w-36 truncate">
          {displayName || user.email || "玩家"}
        </span>
      </Link>

      <button
        onClick={handleLogout}
        className="rounded-full border border-[#BDE8ED] px-4 py-2.5 text-sm font-semibold text-[#638792] transition hover:bg-[#EAF9FA]"
      >
        退出登录
      </button>
    </div>
  );
}
