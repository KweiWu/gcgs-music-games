
import type { Metadata } from "next";
import ThemeToggle from "@/components/theme-toggle";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "GCS Arcade Ranking",
    template: "%s | GCS Arcade Ranking",
  },
  description:
    "GCS Arcade Ranking — 校园 maimai DX 与 CHUNITHM 音游成绩排行榜。",
};

const THEME_INIT_SCRIPT = `(function(){try{var s=localStorage.getItem("campus-arcade-theme");var d=s==="dark"||(!s&&window.matchMedia("(prefers-color-scheme: dark)").matches);if(d)document.documentElement.classList.add("dark");}catch(e){}})();`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="zh-CN" className="h-full antialiased" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="flex min-h-full flex-col bg-[var(--md-surface)] font-sans text-[var(--md-on-surface)] transition-colors duration-200">
        {children}
        <ThemeToggle />
      </body>
    </html>
  );
}
