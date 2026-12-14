
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

export async function PATCH(request: Request) {
  try {
    const supabase = await createClient();

    const {
      data: { user },
      error: userError,
    } = await supabase.auth.getUser();

    if (userError || !user) {
      return NextResponse.json(
        { error: "请先登录。" },
        { status: 401 }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "请求内容无效。" },
        { status: 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { error: "请求内容无效。" },
        { status: 400 }
      );
    }

    const payload = body as Record<string, unknown>;

    if (Object.prototype.hasOwnProperty.call(payload, "className")) {
      return NextResponse.json(
        { error: "班级信息需通过学籍认证申请并由管理员确认。" },
        { status: 400 }
      );
    }

    if (typeof payload.nickname !== "string") {
      return NextResponse.json(
        { error: "昵称格式无效。" },
        { status: 400 }
      );
    }

    const nickname = payload.nickname.trim();

    if (nickname.length < 2 || nickname.length > 30) {
      return NextResponse.json(
        { error: "昵称长度需在 2 到 30 个字符之间。" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { data: updatedProfile, error } = await admin
      .from("profiles")
      .update({ display_name: nickname })
      .eq("user_id", user.id)
      .select("user_id")
      .maybeSingle();

    if (error) {
      console.error("Profile update error:", error);

      return NextResponse.json(
        { error: "资料修改失败，请稍后重试。" },
        { status: 500 }
      );
    }

    if (!updatedProfile) {
      return NextResponse.json(
        { error: "个人资料不存在。" },
        { status: 404 }
      );
    }

    return NextResponse.json({
      success: true,
      message: "个人资料修改成功！",
    });
  } catch {
    return NextResponse.json(
      { error: "服务器发生错误，请稍后重试。" },
      { status: 500 }
    );
  }
}
