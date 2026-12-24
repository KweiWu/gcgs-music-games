"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ChartMatch = {
  id: string;
  song_title: string;
  difficulty: string;
  identity_type: "official" | "manual" | "legacy";
};

function isMissingSchemaError(error: {
  code?: string;
  message?: string;
} | null): boolean {
  if (!error) return false;
  const code = error.code || "";
  const msg = (error.message || "").toLowerCase();
  return (
    code === "PGRST205" ||
    code === "PGRST204" ||
    code === "42P01" ||
    code === "42703" ||
    msg.includes("could not find the table") ||
    msg.includes("could not find the 'chart_id' column") ||
    msg.includes("does not exist")
  );
}

export default function ScoreSubmissionForm() {
  const [game, setGame] = useState("maimai_dx");
  const [songTitle, setSongTitle] = useState("");
  const [difficulty, setDifficulty] = useState("");
  const [rating, setRating] = useState("");
  const [score, setScore] = useState("");
  const [achievedOn, setAchievedOn] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [image, setImage] = useState<File | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [success, setSuccess] = useState(false);

  const isMaimai = game === "maimai_dx";
  const ratingMax = isMaimai ? 16500 : 17.502;

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    setSuccess(false);

    if (!image) {
      setMessage("请先选择成绩截图。");
      return;
    }

    if (!["image/jpeg", "image/png"].includes(image.type)) {
      setMessage("截图只支持 JPG 或 PNG 格式。");
      return;
    }

    if (image.size > 8 * 1024 * 1024) {
      setMessage("截图不能超过 8 MB。");
      return;
    }

    const title = songTitle.trim();
    const ratingValue = Number(rating);
    const scoreValue = Number(score);
    const normalizedDifficulty = difficulty.trim().toUpperCase();

    if (!title) {
      setMessage("请输入歌曲名称。");
      return;
    }

    if (!difficulty) {
      setMessage("请选择歌曲难度。");
      return;
    }

    if (!Number.isFinite(ratingValue) || ratingValue < 0) {
      setMessage("请输入有效的 Rating。");
      return;
    }

    if (ratingValue > ratingMax) {
      setMessage(
        isMaimai
          ? "maimai DX Rating 不能超过 16500。"
          : "CHUNITHM Rating 不能超过 17.502。"
      );
      return;
    }

    if (isMaimai && !Number.isInteger(ratingValue)) {
      setMessage("maimai DX Rating 必须是整数，例如 12091。");
      return;
    }

    if (
      !Number.isInteger(scoreValue) ||
      scoreValue < 0 ||
      scoreValue > 1_100_000
    ) {
      setMessage("请输入有效的整数分数（0 至 1,100,000）。");
      return;
    }

    if (!achievedOn) {
      setMessage("请选择成绩取得日期。");
      return;
    }

    setLoading(true);

    const supabase = createClient();
    let imagePath: string | null = null;

    try {
      const {
        data: { user },
        error: userError,
      } = await supabase.auth.getUser();

      if (userError || !user) {
        throw new Error("登录状态已失效，请重新登录。");
      }

      const { data: profile, error: profileError } = await supabase
        .from("profiles")
        .select("account_status, student_verification_status, class_name")
        .eq("user_id", user.id)
        .single();

      if (profileError || !profile) {
        throw new Error("无法读取你的学生资料，请稍后重试。");
      }

      if (
        profile.account_status !== "active" ||
        profile.student_verification_status !== "verified" ||
        !profile.class_name?.trim()
      ) {
        throw new Error("请先完成学籍认证，才能提交成绩。");
      }

      // 兼容新旧数据库：若启用了 charts 表则先匹配谱面，否则自动跳过直接提交成绩
      let chartId: string | null = null;
      const { data: charts, error: chartError } = await supabase
        .from("charts")
        .select("id, song_title, difficulty, identity_type")
        .eq("game", game)
        .in("identity_type", ["official", "manual"]);

      if (chartError && !isMissingSchemaError(chartError)) {
        throw new Error(`查询曲目失败：${chartError.message}`);
      }

      if (!chartError) {
        const normalizedTitle = title.toLocaleLowerCase();
        const matches = ((charts ?? []) as ChartMatch[]).filter((chart) => {
          return (
            chart.song_title.trim().toLocaleLowerCase() === normalizedTitle &&
            chart.difficulty.trim().toUpperCase() === normalizedDifficulty
          );
        });

        if (matches.length !== 1) {
          const { data: pendingRequests, error: pendingError } = await supabase
            .from("chart_requests")
            .select("id, song_title, difficulty")
            .eq("user_id", user.id)
            .eq("status", "pending")
            .limit(1);

          if (!pendingError || !isMissingSchemaError(pendingError)) {
            if (pendingError) {
              throw new Error(`查询待审核曲目申请失败：${pendingError.message}`);
            }

            if (pendingRequests && pendingRequests.length > 0) {
              throw new Error(
                `你已有一条待审核的曲目申请（${pendingRequests[0].song_title} - ${pendingRequests[0].difficulty}）。请等待审核完成后再申请其他曲目。`
              );
            }

            const { error: requestError } = await supabase
              .from("chart_requests")
              .insert({
                user_id: user.id,
                game,
                song_title: title,
                difficulty: difficulty.trim(),
                status: "pending",
              });

            if (requestError) {
              if (requestError.code === "23505") {
                throw new Error("你已有一条待审核的曲目申请，请等待审核完成。");
              }
              throw new Error(`曲目申请提交失败：${requestError.message}`);
            }

            setSuccess(true);
            setMessage(
              matches.length === 0
                ? "暂未找到这首曲目的正式记录，已提交曲目申请。管理员审核通过后，请重新提交成绩。截图尚未上传。"
                : "找到多个同名同难度曲目，无法安全确定具体曲目。已提交曲目申请，请等待管理员审核。截图尚未上传。"
            );
            return;
          }
        } else {
          chartId = matches[0].id;
        }
      }

      const extension = image.type === "image/png" ? "png" : "jpg";
      imagePath = `${user.id}/${crypto.randomUUID()}.${extension}`;

      const { error: uploadError } = await supabase.storage
        .from("private-submissions")
        .upload(imagePath, image, {
          cacheControl: "3600",
          upsert: false,
          contentType: image.type,
        });

      if (uploadError) {
        throw new Error(`截图上传失败：${uploadError.message}`);
      }

      const basePayload: Record<string, unknown> = {
        user_id: user.id,
        game,
        song_title: title,
        difficulty: difficulty.trim(),
        score: scoreValue,
        rating: ratingValue,
        achieved_on: achievedOn,
        evidence_path: imagePath,
        status: "pending",
      };

      let { error: insertError } = await supabase
        .from("score_submissions")
        .insert(chartId ? { ...basePayload, chart_id: chartId } : basePayload);

      if (insertError && chartId && isMissingSchemaError(insertError)) {
        const retry = await supabase
          .from("score_submissions")
          .insert(basePayload);
        insertError = retry.error;
      }

      if (insertError) {
        throw new Error(`成绩提交失败：${insertError.message}`);
      }

      setSuccess(true);
      setMessage("成绩提交成功！现在等待管理员审核。");

      setSongTitle("");
      setDifficulty("");
      setRating("");
      setScore("");
      setAchievedOn(new Date().toISOString().slice(0, 10));
      setImage(null);

      const fileInput = document.getElementById(
        "score-image"
      ) as HTMLInputElement | null;

      if (fileInput) {
        fileInput.value = "";
      }
    } catch (error) {
      if (imagePath) {
        await supabase.storage
          .from("private-submissions")
          .remove([imagePath]);
      }

      setMessage(
        error instanceof Error ? error.message : "提交失败，请稍后重试。"
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5">
      <div>
        <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
          选择游戏
        </label>
        <select
          value={game}
          onChange={(e) => {
            setGame(e.target.value);
            setRating("");
          }}
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
        >
          <option value="maimai_dx">maimai DX</option>
          <option value="chunithm">CHUNITHM</option>
        </select>
      </div>

      <div>
        <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
          歌曲名称
        </label>
        <input
          type="text"
          required
          maxLength={120}
          value={songTitle}
          onChange={(e) => setSongTitle(e.target.value)}
          placeholder="请输入代表曲目名称"
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
        />
      </div>

      <div>
        <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
          难度
        </label>
        <select
          required
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
        >
          <option value="">请选择难度</option>
          <option value="BASIC">BASIC</option>
          <option value="ADVANCED">ADVANCED</option>
          <option value="EXPERT">EXPERT</option>
          <option value="MASTER">MASTER</option>
          <option value="Re:MASTER">Re:MASTER</option>
          <option value="ULTIMA">ULTIMA</option>
        </select>
      </div>

      <div>
        <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
          玩家总 Rating
        </label>
        <input
          type="number"
          step={isMaimai ? "1" : "0.001"}
          min="0"
          max={ratingMax}
          required
          value={rating}
          onChange={(e) => setRating(e.target.value)}
          placeholder={
            isMaimai
              ? "例如：12091（最高 16500）"
              : "例如：16.500（最高 17.502）"
          }
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
        />
        <p className="mt-2 text-xs text-[var(--md-on-surface-variant)]">
          {isMaimai
            ? "maimai DX：请输入整数总 Rating，范围 0–16500。"
            : "CHUNITHM：请输入小数总 Rating，范围 0–17.502。"}
        </p>
      </div>

      <div>
        <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
          分数
        </label>
        <input
          type="number"
          step="1"
          min="0"
          max="1100000"
          required
          value={score}
          onChange={(e) => setScore(e.target.value)}
          placeholder={
            isMaimai ? "请输入 DX Score（整数）" : "请输入曲目 Score（0–1010000）"
          }
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
        />
      </div>

      <div>
        <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
          成绩取得日期
        </label>
        <input
          type="date"
          required
          max={new Date().toISOString().slice(0, 10)}
          value={achievedOn}
          onChange={(e) => setAchievedOn(e.target.value)}
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] px-4 py-3 text-sm text-[var(--md-on-surface)] outline-none transition focus:border-[var(--md-primary)] focus:ring-2 focus:ring-[var(--md-primary)]/20"
        />
      </div>

      <div>
        <label className="mb-2 block text-xs font-bold tracking-wider text-[var(--md-on-surface-variant)]">
          成绩截图
        </label>
        <input
          id="score-image"
          type="file"
          accept="image/jpeg,image/png"
          required
          onChange={(e) => setImage(e.target.files?.[0] ?? null)}
          className="w-full rounded-2xl border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-lowest)] p-3 text-sm text-[var(--md-on-surface-variant)] file:mr-4 file:rounded-full file:border-0 file:bg-[var(--md-primary-container)] file:px-4 file:py-2 file:text-xs file:font-bold file:text-[var(--md-on-primary-container)]"
        />
        <p className="mt-2 text-xs text-[var(--md-on-surface-variant)]">
          支持 JPG、PNG，最大 8 MB。
        </p>
      </div>

      {message && (
        <div
          className={`rounded-2xl p-4 text-sm font-medium ${
            success
              ? "bg-[var(--md-primary-container)] text-[var(--md-on-primary-container)]"
              : "bg-[var(--md-error-container)] text-[var(--md-on-error-container)]"
          }`}
        >
          {message}
        </div>
      )}

      <div className="rounded-2xl bg-[var(--md-secondary-container)]/70 p-4 text-xs leading-6 text-[var(--md-on-secondary-container)]">
        手动上传的截图成绩会进入待审核队列，审核通过后进入全校排行榜；你也可以使用上方查分器一键核验直传。
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-full bg-[var(--md-primary)] px-5 py-3.5 text-sm font-bold text-[var(--md-on-primary)] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? "正在提交…" : "提交截图成绩"}
      </button>
    </form>
  );
}
