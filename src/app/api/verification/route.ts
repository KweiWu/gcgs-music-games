import { NextRequest, NextResponse, connection } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ACADEMIC_PROGRAM_LABELS,
  ALLOWED_ACADEMIC_PROGRAMS,
} from "@/lib/programs";

export async function POST(request: NextRequest) {
  await connection();

  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "登录状态已失效，请重新登录。" },
        { status: 401 }
      );
    }

    let body: Record<string, unknown>;
    try {
      body = (await request.json()) as Record<string, unknown>;
    } catch {
      return NextResponse.json({ error: "无效的请求内容。" }, { status: 400 });
    }

    const academicProgram = String(body.academicProgram ?? "").trim();
    const className = String(body.className ?? "").trim();
    const realName = String(body.realName ?? "").trim();
    const studentId = String(body.studentId ?? "").trim();

    if (
      !ALLOWED_ACADEMIC_PROGRAMS.includes(
        academicProgram as (typeof ALLOWED_ACADEMIC_PROGRAMS)[number]
      )
    ) {
      return NextResponse.json(
        { error: "请选择有效的所属学部。" },
        { status: 400 }
      );
    }

    if (className.length < 1 || className.length > 30) {
      return NextResponse.json(
        { error: "请填写 1 至 30 个字符的班级名称。" },
        { status: 400 }
      );
    }

    if (realName.length < 2 || realName.length > 80) {
      return NextResponse.json(
        { error: "请填写 2 至 80 个字符的姓名（中英文均可）。" },
        { status: 400 }
      );
    }

    // 允许中文、英文、数字、空格、常见姓名分隔符（· . - '）
    if (!/^[\p{L}\p{M}\s·.\-']+$/u.test(realName)) {
      return NextResponse.json(
        { error: "姓名格式不正确，支持中文或英文姓名。" },
        { status: 400 }
      );
    }

    if (studentId.length < 2 || studentId.length > 40) {
      return NextResponse.json(
        { error: "请填写 2 至 40 个字符的学号。" },
        { status: 400 }
      );
    }

    if (/[\r\n]/.test(className) || /[\r\n]/.test(studentId)) {
      return NextResponse.json(
        { error: "输入内容不能包含换行符。" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();

    const { data: profile, error: profileError } = await admin
      .from("profiles")
      .select("account_status, student_verification_status")
      .eq("user_id", user.id)
      .maybeSingle();

    if (profileError || !profile) {
      return NextResponse.json(
        { error: "无法读取个人资料，请稍后重试。" },
        { status: 500 }
      );
    }

    if (profile.account_status !== "active") {
      return NextResponse.json(
        { error: "当前账号状态不可提交学籍认证申请。" },
        { status: 403 }
      );
    }

    if (profile.student_verification_status === "verified") {
      return NextResponse.json(
        { error: "你的学籍已经认证通过，无需重复提交。" },
        { status: 400 }
      );
    }

    const { data: existingRequests, error: checkError } = await admin
      .from("student_verification_requests")
      .select("id")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .limit(1);

    if (checkError) {
      return NextResponse.json(
        { error: "无法检查现有申请状态，请稍后重试。" },
        { status: 500 }
      );
    }

    if (existingRequests && existingRequests.length > 0) {
      return NextResponse.json(
        { error: "你已有一份待审核的学籍认证申请，请等待处理。" },
        { status: 409 }
      );
    }

    // 同步更新用户填写的学部与班级到 profiles
    const { error: updateProfileError } = await admin
      .from("profiles")
      .update({
        academic_program: academicProgram,
        class_name: className,
      })
      .eq("user_id", user.id);

    if (updateProfileError) {
      console.error("Failed to sync profile class/program:", updateProfileError);
      return NextResponse.json(
        { error: "同步学部与班级资料失败，请稍后重试。" },
        { status: 500 }
      );
    }

    const programLabel =
      ACADEMIC_PROGRAM_LABELS[academicProgram] || academicProgram;
    const applicantNote = [
      `学部：${programLabel}`,
      `班级：${className}`,
      `姓名：${realName}`,
      `学号：${studentId}`,
    ].join("\n");

    const { error: insertError } = await admin
      .from("student_verification_requests")
      .insert({
        user_id: user.id,
        applicant_note: applicantNote,
        evidence_path: null,
        status: "pending",
      });

    if (insertError) {
      console.error("Failed to insert student verification:", insertError);
      return NextResponse.json(
        { error: "申请提交失败，请稍后重试。" },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "学籍认证申请已提交，审核通过后状态会自动更新。",
    });
  } catch (error) {
    console.error("Student verification API error:", error);
    return NextResponse.json(
      { error: "提交学籍认证时发生未知错误，请稍后重试。" },
      { status: 500 }
    );
  }
}
