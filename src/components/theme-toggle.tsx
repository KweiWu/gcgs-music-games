"use client";

import { useCallback, useEffect, useSyncExternalStore } from "react";
import { Moon, Sun } from "lucide-react";

type ThemeMode = "light" | "dark";

const THEME_STORAGE_KEY = "campus-arcade-theme";
const themeListeners = new Set<() => void>();

function subscribeTheme(listener: () => void) {
  themeListeners.add(listener);
  return () => {
    themeListeners.delete(listener);
  };
}

function getThemeSnapshot(): ThemeMode {
  if (typeof window === "undefined") return "light";
  return document.documentElement.classList.contains("dark")
    ? "dark"
    : "light";
}

function getServerThemeSnapshot(): ThemeMode {
  return "light";
}

function applyTheme(mode: ThemeMode) {
  if (typeof document === "undefined") return;
  document.documentElement.classList.toggle("dark", mode === "dark");
  try {
    window.localStorage.setItem(THEME_STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors.
  }
  for (const listener of themeListeners) {
    listener();
  }
}

export default function ThemeToggle() {
  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );

  // Sync if user changes OS preference when no manual choice is stored.
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = () => {
      try {
        if (!window.localStorage.getItem(THEME_STORAGE_KEY)) {
          document.documentElement.classList.toggle("dark", media.matches);
          for (const listener of themeListeners) listener();
        }
      } catch {
        // Ignore.
      }
    };
    media.addEventListener("change", onChange);
    return () => media.removeEventListener("change", onChange);
  }, []);

  const toggle = useCallback(() => {
    applyTheme(theme === "dark" ? "light" : "dark");
  }, [theme]);

  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={theme === "dark" ? "切换浅色主题" : "切换深色主题"}
      title={theme === "dark" ? "切换浅色主题" : "切换深色主题"}
      className="fixed bottom-5 right-5 z-50 inline-flex items-center gap-2 rounded-full border border-[var(--md-outline-variant)] bg-[var(--md-surface-container-high)]/95 px-4 py-2.5 text-xs font-bold text-[var(--md-on-surface)] shadow-lg backdrop-blur-md transition hover:bg-[var(--md-secondary-container)] hover:text-[var(--md-on-secondary-container)]"
    >
      {theme === "dark" ? (
        <>
          <Sun className="h-4 w-4 text-amber-300" />
          <span>浅色模式</span>
        </>
      ) : (
        <>
          <Moon className="h-4 w-4 text-[var(--md-primary)]" />
          <span>深色模式</span>
        </>
      )}
    </button>
  );
}
