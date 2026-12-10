
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

type AvatarUploadProps = {
  userId: string;
  currentAvatar: string | null;
};

export default function AvatarUpload({
  userId,
  currentAvatar,
}: AvatarUploadProps) {
  const [avatarUrl, setAvatarUrl] = useState(currentAvatar);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const router = useRouter();

  async function handleUpload(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0];

    if (!file) return;

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (!allowedTypes.includes(file.type)) {
      setMessage("只支持 JPG、PNG 和 WebP 图片。");
      event.target.value = "";
      return;
    }

    if (file.size > 2 * 1024 * 1024) {
      setMessage("图片不能超过 2MB。");
      event.target.value = "";
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      const supabase = createClient();
      const filePath = `${userId}/avatar.webp`;

      const image = new Image();
      const objectUrl = URL.createObjectURL(file);

      try {
        await new Promise<void>((resolve, reject) => {
          image.onload = () => resolve();
          image.onerror = () => reject(new Error("图片读取失败。"));
          image.src = objectUrl;
        });

        const canvas = document.createElement("canvas");
        const maxDimension = 512;

        const scale = Math.min(
          1,
          maxDimension / Math.max(image.width, image.height)
        );

        canvas.width = Math.round(image.width * scale);
        canvas.height = Math.round(image.height * scale);

        const context = canvas.getContext("2d");

        if (!context) {
          throw new Error("图片处理失败。");
        }

        context.drawImage(image, 0, 0, canvas.width, canvas.height);

        const webpBlob = await new Promise<Blob>((resolve, reject) => {
          canvas.toBlob(
            (blob) => {
              if (blob) {
                resolve(blob);
              } else {
                reject(new Error("图片转换失败。"));
              }
            },
            "image/webp",
            0.85
          );
        });

        const { error: uploadError } = await supabase.storage
          .from("avatars")
          .upload(filePath, webpBlob, {
            upsert: true,
            contentType: "image/webp",
            cacheControl: "0",
          });

        if (uploadError) {
          throw uploadError;
        }
      } finally {
        URL.revokeObjectURL(objectUrl);
      }

      const { data } = supabase.storage
        .from("avatars")
        .getPublicUrl(filePath);

      const publicAvatarUrl = data.publicUrl;

      const { error: syncError } = await supabase.rpc(
        "set_my_avatar_url",
        {
          p_avatar_url: publicAvatarUrl,
        }
      );

      if (syncError) {
        console.error("Avatar database sync error:", syncError);
        setMessage("头像文件已上传，但资料同步失败，请稍后重试。");
        return;
      }

      setAvatarUrl(`${publicAvatarUrl}?t=${Date.now()}`);
      setMessage("头像上传并同步成功！");
      router.refresh();
    } catch (error) {
      console.error("Avatar upload error:", error);
      setMessage("头像上传失败，请稍后重试。");
    } finally {
      setLoading(false);
      event.target.value = "";
    }
  }

  return (
    <div className="mt-8 flex flex-col items-center">
      <div className="flex h-28 w-28 items-center justify-center overflow-hidden rounded-full border-4 border-[var(--md-primary-container)] bg-[var(--md-surface-container-lowest)]">
        {avatarUrl ? (
          <img
            src={avatarUrl}
            alt="玩家头像"
            className="h-full w-full object-cover"
          />
        ) : (
          <span className="text-4xl">🎮</span>
        )}
      </div>

      <label className="mt-4 cursor-pointer rounded-full bg-[var(--md-primary)] px-6 py-2.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110">
        {loading ? "上传中..." : "上传头像"}

        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          disabled={loading}
          onChange={handleUpload}
        />
      </label>

      <p className="mt-2 text-xs text-[var(--md-on-surface-variant)]">
        支持 JPG、PNG、WebP，最大 2MB
      </p>

      {message && (
        <p role="status" className="mt-3 text-sm font-medium text-[var(--md-primary)]">
          {message}
        </p>
      )}
    </div>
  );
}
