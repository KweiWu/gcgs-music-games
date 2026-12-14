
"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

type ChartMatch = {
  id: string;
  song_title: string;
  difficulty: string;
  identity_type: "official" | "manual" | "legacy";
};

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

    if (!Number.isInteger(scoreValue) || scoreValue < 0) {
      setMessage("请输入有效的整数分数。");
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
        .select(
          "account_status, student_verification_status, class_name"
        )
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
        throw new Error("请先完成学籍认证并填写班级，才能提交成绩。");
      }

      // 只匹配正式曲目，不自动使用历史 legacy 曲目。
      const { data: charts, error: chartError } = await supabase
        .from("charts")
        .select("id, song_title, difficulty, identity_type")
        .eq("game", game)
        .in("identity_type", ["official", "manual"]);

      if (chartError) {
        throw new Error(`查询曲目失败：${chartError.message}`);
      }

      const normalizedTitle = title.toLocaleLowerCase();

      const matches = ((charts ?? []) as ChartMatch[]).filter((chart) => {
        return (
          chart.song_title.trim().toLocaleLowerCase() === normalizedTitle &&
          chart.difficulty.trim().toUpperCase() === normalizedDifficulty
        );
      });

      if (matches.length !== 1) {
        // 没有唯一匹配曲目：创建曲目申请，不上传截图，也不提交成绩。
        const { data: pendingRequests, error: pendingError } = await supabase
          .from("chart_requests")
          .select("id, song_title, difficulty")
          .eq("user_id", user.id)
          .eq("status", "pending")
          .limit(1);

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

      const chartId = matches[0].id;

      // 只有确认唯一曲目后才上传截图。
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

      const { error: insertError } = await supabase
        .from("score_submissions")
        .insert({
          user_id: user.id,
          chart_id: chartId,
          game,
          song_title: title,
          difficulty: difficulty.trim(),
          score: scoreValue,
          rating: ratingValue,
          achieved_on: achievedOn,
          evidence_path: imagePath,
          status: "pending",
        });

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
    <form onSubmit={handleSubmit} className="space-y-6">
      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-700">
          选择游戏
        </label>
        <select
          value={game}
          onChange={(e) => {
            setGame(e.target.value);
            setRating("");
          }}
          className="w-full rounded-xl border border-cyan-100 bg-white px-4 py-3 text-slate-700 outline-none focus:border-cyan-400"
        >
          <option value="maimai_dx">maimai DX</option>
          <option value="chunithm">CHUNITHM</option>
        </select>
      </div>

      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-700">
          歌曲名称
        </label>
        <input
          type="text"
          required
          maxLength={120}
          value={songTitle}
          onChange={(e) => setSongTitle(e.target.value)}
          placeholder="请输入歌曲名称"
          className="w-full rounded-xl border border-cyan-100 px-4 py-3 text-slate-700 outline-none focus:border-cyan-400"
        />
      </div>

      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-700">
          难度
        </label>
        <select
          required
          value={difficulty}
          onChange={(e) => setDifficulty(e.target.value)}
          className="w-full rounded-xl border border-cyan-100 bg-white px-4 py-3 text-slate-700 outline-none focus:border-cyan-400"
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
        <label className="mb-2 block text-sm font-semibold text-slate-700">
          Rating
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
          className="w-full rounded-xl border border-cyan-100 px-4 py-3 text-slate-700 outline-none focus:border-cyan-400"
        />
        <p className="mt-2 text-xs text-slate-400">
          {isMaimai
            ? "maimai DX：请输入整数，范围 0–16500。"
            : "CHUNITHM：请输入小数，范围 0–17.502。"}
        </p>
      </div>

      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-700">
          分数
        </label>
        <input
          type="number"
          step="1"
          min="0"
          required
          value={score}
          onChange={(e) => setScore(e.target.value)}
          placeholder="请输入游戏分数"
          className="w-full rounded-xl border border-cyan-100 px-4 py-3 text-slate-700 outline-none focus:border-cyan-400"
        />
      </div>

      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-700">
          成绩取得日期
        </label>
        <input
          type="date"
          required
          max={new Date().toISOString().slice(0, 10)}
          value={achievedOn}
          onChange={(e) => setAchievedOn(e.target.value)}
          className="w-full rounded-xl border border-cyan-100 px-4 py-3 text-slate-700 outline-none focus:border-cyan-400"
        />
      </div>

      <div>
        <label className="mb-2 block text-sm font-semibold text-slate-700">
          成绩截图
        </label>
        <input
          id="score-image"
          type="file"
          accept="image/jpeg,image/png"
          required
          onChange={(e) => setImage(e.target.files?.[0] ?? null)}
          className="w-full rounded-xl border border-cyan-100 bg-white p-3 text-sm text-slate-600 file:mr-4 file:rounded-lg file:border-0 file:bg-cyan-100 file:px-4 file:py-2 file:font-medium file:text-cyan-700"
        />
        <p className="mt-2 text-xs text-slate-400">
          支持 JPG、PNG，最大 8 MB。
        </p>
      </div>

      {message && (
        <div
          className={`rounded-xl p-4 text-sm ${
            success
              ? "bg-green-50 text-green-700"
              : "bg-amber-50 text-amber-700"
          }`}
        >
          {message}
        </div>
      )}

      <div className="rounded-xl bg-amber-50 p-4 text-sm leading-6 text-amber-700">
        提交的成绩会先进入待审核状态。只有完成学籍认证的学生才能提交成绩。
        曲目不存在时，需要先申请曲目并等待管理员审核。
        成绩审核通过后，才会进入正式排行榜。
      </div>

      <button
        type="submit"
        disabled={loading}
        className="w-full rounded-xl bg-cyan-600 px-5 py-3.5 font-semibold text-white transition hover:bg-cyan-700 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {loading ? "正在提交…" : "提交成绩"}
      </button>
    </form>
  );
}
