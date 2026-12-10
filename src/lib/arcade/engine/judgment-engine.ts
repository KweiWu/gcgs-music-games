import type { ChartNote, Judgment, MaimaiRank } from "../types";

export const JUDGMENT_WINDOWS = {
  "critical-perfect": 30,
  perfect: 60,
  great: 100,
  good: 150,
} as const;

export const TOUCH_EARLY_WINDOW = 180;
export const TOUCH_LATE_WINDOW = 280;

export const TOUCH_JUDGMENT_WINDOWS = {
  early: {
    "critical-perfect": 65,
    perfect: 105,
    great: 145,
    good: TOUCH_EARLY_WINDOW,
  },
  late: {
    "critical-perfect": 90,
    perfect: 150,
    great: 215,
    good: TOUCH_LATE_WINDOW,
  },
} as const;

export type TimingBias = "fast" | "late" | null;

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

/**
 * Maimai DX Touch notes use an asymmetric timing window:
 * Early up to -180ms, and a wider Late window up to +280ms (~17 frames at 60fps).
 */
export function calculateTouchJudgment(
  offsetMs: number
): Judgment {
  const windows =
    offsetMs < 0
      ? TOUCH_JUDGMENT_WINDOWS.early
      : TOUCH_JUDGMENT_WINDOWS.late;
  const offset = Math.abs(offsetMs);

  if (offset <= windows["critical-perfect"]) {
    return "critical-perfect";
  }

  if (offset <= windows.perfect) {
    return "perfect";
  }

  if (offset <= windows.great) {
    return "great";
  }

  if (offset <= windows.good) {
    return "good";
  }

  return "miss";
}

export function getTimingBias(
  offsetMs: number,
  judgment: Judgment
): TimingBias {
  if (judgment === "critical-perfect" || judgment === "miss") {
    return null;
  }

  return offsetMs < 0 ? "fast" : "late";
}

export function getNoteWeight(note: ChartNote): number {
  if (note.isBreak) return 5;
  if (note.type === "slide") return 3;
  if (note.type === "hold") return 2;
  return 1;
}

const BASE_RATIO: Record<Judgment, number> = {
  "critical-perfect": 1,
  perfect: 1,
  great: 0.8,
  good: 0.5,
  miss: 0,
};

const BREAK_BASE_RATIO: Record<Judgment, number> = {
  "critical-perfect": 1,
  perfect: 0.75,
  great: 0.5,
  good: 0.4,
  miss: 0,
};

const BREAK_BONUS_RATIO: Record<Judgment, number> = {
  "critical-perfect": 1,
  perfect: 0.75,
  great: 0.4,
  good: 0.3,
  miss: 0,
};

export function calculateMaimaiAchievement(
  notes: ChartNote[],
  judgedResults: ReadonlyMap<string, Judgment>
): number {
  if (notes.length === 0) return 0;

  let totalBaseWeight = 0;
  let earnedBaseWeight = 0;
  let totalBreakCount = 0;
  let earnedBreakBonus = 0;

  for (const note of notes) {
    const weight = getNoteWeight(note);
    totalBaseWeight += weight;

    if (note.isBreak) {
      totalBreakCount += 1;
    }

    const judgment = judgedResults.get(note.id);
    if (!judgment) continue;

    if (note.isBreak) {
      earnedBaseWeight += weight * BREAK_BASE_RATIO[judgment];
      earnedBreakBonus += BREAK_BONUS_RATIO[judgment];
    } else {
      earnedBaseWeight += weight * BASE_RATIO[judgment];
    }
  }

  const basePercent =
    totalBaseWeight > 0
      ? (earnedBaseWeight / totalBaseWeight) * 100
      : 0;

  const bonusPercent =
    totalBreakCount > 0
      ? (earnedBreakBonus / totalBreakCount) * 1
      : 0;

  return basePercent + bonusPercent;
}

/**
 * Maimai DX "ACHIEVEMENT-" display: starts from max (101% with Breaks, 100%
 * otherwise) and deducts lost score as notes are judged.
 */
export function calculateMaimaiMinusAchievement(
  notes: ChartNote[],
  judgedResults: ReadonlyMap<string, Judgment>
): number {
  if (notes.length === 0) return 100;

  let totalBaseWeight = 0;
  let lostBaseWeight = 0;
  let totalBreakCount = 0;
  let lostBreakBonus = 0;

  for (const note of notes) {
    const weight = getNoteWeight(note);
    totalBaseWeight += weight;

    if (note.isBreak) {
      totalBreakCount += 1;
    }

    const judgment = judgedResults.get(note.id);
    if (!judgment) continue;

    if (note.isBreak) {
      lostBaseWeight += weight * (1 - BREAK_BASE_RATIO[judgment]);
      lostBreakBonus += 1 - BREAK_BONUS_RATIO[judgment];
    } else {
      lostBaseWeight += weight * (1 - BASE_RATIO[judgment]);
    }
  }

  const maxPercent = totalBreakCount > 0 ? 101 : 100;
  const lostBasePercent =
    totalBaseWeight > 0 ? (lostBaseWeight / totalBaseWeight) * 100 : 0;
  const lostBonusPercent =
    totalBreakCount > 0 ? (lostBreakBonus / totalBreakCount) * 1 : 0;

  return Math.max(0, maxPercent - lostBasePercent - lostBonusPercent);
}

export function getMaimaiRank(achievement: number): MaimaiRank {
  if (achievement >= 100.5) return "SSS+";
  if (achievement >= 100.0) return "SSS";
  if (achievement >= 99.5) return "SS+";
  if (achievement >= 99.0) return "SS";
  if (achievement >= 98.0) return "S+";
  if (achievement >= 97.0) return "S";
  if (achievement >= 94.0) return "AAA";
  if (achievement >= 90.0) return "AA";
  if (achievement >= 80.0) return "A";
  if (achievement >= 75.0) return "BBB";
  if (achievement >= 70.0) return "BB";
  if (achievement >= 60.0) return "B";
  if (achievement >= 50.0) return "C";
  return "D";
}

export function getEachNoteIds(notes: ChartNote[]): Set<string> {
  const eachIds = new Set<string>();
  const sorted = [...notes].sort((a, b) => a.time - b.time);

  let groupStart = 0;

  for (let i = 1; i <= sorted.length; i += 1) {
    const sameGroup =
      i < sorted.length &&
      sorted[i].time - sorted[groupStart].time <= 2;

    if (sameGroup) continue;

    if (i - groupStart > 1) {
      for (let j = groupStart; j < i; j += 1) {
        eachIds.add(sorted[j].id);
      }
    }

    groupStart = i;
  }

  return eachIds;
}