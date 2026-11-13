
import { NextResponse } from "next/server";
import { createClient } from "@supabase/supabase-js";

const ALLOWED_PROGRAMS = [
  "a_level",
  "ap",
  "ib",
  "mainland_gaokao",
];

export async function POST(request: Request) {
  try {
    const body = await request.json();

    const nickname = String(body.nickname ?? "").trim();
    const email = String(body.email ?? "").trim().toLowerCase();
    const password = String(body.password ?? "");
    const className = String(body.class_name ?? "").trim();
    const academicProgram = String(body.academic_program ?? "").trim();

    const campusAnswer = String(body.campusAnswer ?? "")
      .normalize("NFKC")
      .replace(/\s/g, "");

    // 检查昵称
    if (nickname.length < 2 || nickname.length > 30) {
      return NextResponse.json(
        { error: "昵称长度必须为 2 至 30 个字符。" },
        { status: 400 }
      );
    }

    // 检查邮箱
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json(
        { error: "请输入有效的邮箱地址。" },
        { status: 400 }
      );
    }

    // 检查密码
    if (password.length < 8 || password.length > 72) {
      return NextResponse.json(
        { error: "密码长度必须为 8 至 72 个字符。" },
        { status: 400 }
      );
    }

    // 检查班级
    if (!className || className.length > 30) {
      return NextResponse.json(
        { error: "班级不能为空，且不能超过 30 个字符。" },
        { status: 400 }
      );
    }

    // 检查课程项目
    if (!ALLOWED_PROGRAMS.includes(academicProgram)) {
      return NextResponse.json(
        { error: "请选择有效的课程项目。" },
        { status: 400 }
      );
    }

    // 验证校园问题
    const allowedAnswers = (
      process.env.CAMPUS_QUESTION_ANSWERS ?? ""
    )
      .split(",")
      .map((answer) =>
        answer.normalize("NFKC").replace(/\s/g, "")
      )
      .filter(Boolean);

    if (
      allowedAnswers.length === 0 ||
      !allowedAnswers.includes(campusAnswer)
    ) {
      return NextResponse.json(
        { error: "校园问题回答错误，请重新尝试。" },
        { status: 400 }
      );
    }

    // Supabase 服务端配置
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const secretKey = process.env.SUPABASE_SECRET_KEY;

    if (!supabaseUrl || !secretKey) {
      throw new Error("Supabase server configuration is missing.");
    }

    const supabase = createClient(supabaseUrl, secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // 创建账号
    const { data, error } = await supabase.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: {
        display_name: nickname,
        class_name: className,
        academic_program: academicProgram,
      },
    });

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "注册成功！现在可以登录了。",
      userId: data.user.id,
    });
  } catch (error) {
    console.error("Registration error:", error);

    return NextResponse.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "注册失败，请稍后重试。",
      },
      { status: 500 }
    );
  }
}
