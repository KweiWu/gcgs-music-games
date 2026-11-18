import type { Judgment } from "../types";

export const JUDGMENT_WINDOWS = {
  "critical-perfect": 30,
  perfect: 60,
  great: 100,
  good: 150,
} as const;

export function calculateJudgment(
  offsetMs: number
): Judgment {
  const offset = Math.abs(offsetMs);

  if (offset <= JUDGMENT_WINDOWS["critical-perfect"]) {
    return "critical-perfect";
  }

  if (offset <= JUDGMENT_WINDOWS.perfect) {
    return "perfect";
  }

  if (offset <= JUDGMENT_WINDOWS.great) {
    return "great";
  }

  if (offset <= JUDGMENT_WINDOWS.good) {
    return "good";
  }

  return "miss";
}