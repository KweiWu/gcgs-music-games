"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { GameClock } from "./game-clock";

export type GameStatus = "idle" | "playing" | "paused";

export function useGameClock() {
  const clockRef = useRef<GameClock | null>(null);

  const [status, setStatus] = useState<GameStatus>("idle");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [error, setError] = useState<string | null>(null);

  // 创建和销毁音乐时钟
  useEffect(() => {
    const clock = new GameClock();
    clockRef.current = clock;

    return () => {
      clockRef.current = null;
      void clock.dispose();
    };
  }, []);

  // 开始或继续游戏
  const startOrResume = useCallback(async () => {
    const clock = clockRef.current;

    if (!clock) return;

    try {
      if (status === "paused") {
        await clock.resume();
      } else {
        await clock.start();
      }

      setElapsedMs(clock.getTimeMs());
      setError(null);
      setStatus("playing");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "无法启动音乐时钟"
      );
    }
  }, [status]);

  // 暂停游戏
  const pause = useCallback(() => {
    const clock = clockRef.current;

    if (!clock) return;

    clock.pause();
    setElapsedMs(clock.getTimeMs());
    setStatus("paused");
  }, []);

  // 重新开始游戏
  const restart = useCallback(async () => {
    const clock = clockRef.current;

    if (!clock) return;

    try {
      await clock.start();

      setElapsedMs(0);
      setError(null);
      setStatus("playing");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "无法重新启动音乐时钟"
      );
    }
  }, []);

  // 使用 requestAnimationFrame 更新游戏时间
  useEffect(() => {
    if (status !== "playing") return;

    let animationFrame = 0;

    const update = () => {
      const clock = clockRef.current;

      if (!clock || !clock.isRunning()) return;

      setElapsedMs(clock.getTimeMs());

      animationFrame = requestAnimationFrame(update);
    };

    animationFrame = requestAnimationFrame(update);

    return () => {
      cancelAnimationFrame(animationFrame);
    };
  }, [status]);

  return {
    status,
    elapsedMs,
    error,
    startOrResume,
    pause,
    restart,
  };
}