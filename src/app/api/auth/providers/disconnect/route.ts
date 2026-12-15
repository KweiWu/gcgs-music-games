import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";

const ALLOWED_PROVIDERS = new Set(["waterfish", "lxns", "gexzh"]);

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
      error: authError,
    } = await supabase.auth.getUser();

    if (authError || !user) {
      return NextResponse.json(
        { error: "请先登录后再操作。" },
        { status: 401 }
      );
    }

    let body: { provider?: unknown };
    try {
      body = (await request.json()) as { provider?: unknown };
    } catch {
      return NextResponse.json(
        { error: "无效的请求格式。" },
        { status: 400 }
      );
    }

    const provider =
      typeof body.provider === "string" ? body.provider.trim() : "";

    if (!ALLOWED_PROVIDERS.has(provider)) {
      return NextResponse.json(
        { error: "不支持的绑定类型。" },
        { status: 400 }
      );
    }

    if (
      provider === "gexzh" &&
      user.email?.toLowerCase().endsWith("@gexzh.campus.local")
    ) {
      return NextResponse.json(
        { error: "当前账号通过鸽小站直接创建，无法解除鸽小站绑定。" },
        { status: 400 }
      );
    }

    const admin = createAdminClient();
    const { error: deleteError } = await admin
      .from("provider_connections")
      .delete()
      .eq("user_id", user.id)
      .eq("provider", provider);

    if (deleteError) {
      console.error("Failed to disconnect provider:", deleteError);
      return NextResponse.json(
        { error: "解除绑定失败，请稍后重试。" },
        { status: 500 }
      );
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Disconnect provider API error:", error);
    return NextResponse.json(
      { error: "解除绑定时发生未知错误，请稍后重试。" },
      { status: 500 }
    );
  }
}
