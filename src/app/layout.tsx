
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "GCS Arcade Ranking",
    template: "%s | GCS Arcade Ranking",
  },
  description:
    "GCS Arcade Ranking — 校园 maimai DX 与 CHUNITHM 音游成绩排行榜。",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased">
      <body className="min-h-full flex flex-col font-sans">{children}</body>
    </html>
  );
}
