import "server-only";

import type {
  LxnsMaimaiScore,
  LxnsChunithmScore,
  NormalizedLxnsRecord,
} from "./types";

const MAIMAI_DIFFICULTIES = [
  "Basic",
  "Advanced",
  "Expert",
  "Master",
  "Re:MASTER",
] as const;

const CHUNITHM_DIFFICULTIES = [
  "Basic",
  "Advanced",
  "Expert",
  "Master",
  "Ultima",
] as const;

function getMaimaiDifficultyLabel(levelIndex: number): string {
  return MAIMAI_DIFFICULTIES[levelIndex] ?? `LEVEL_${levelIndex}`;
}

function getChunithmDifficultyLabel(levelIndex: number): string {
  return CHUNITHM_DIFFICULTIES[levelIndex] ?? `LEVEL_${levelIndex}`;
}

function formatComboStatus(value?: string | null): string {
  if (!value) return "";
  return value.toUpperCase();
}

function normalizeMaimaiScore(score: LxnsMaimaiScore): NormalizedLxnsRecord {
  const levelIndex = Number(score.level_index ?? 0);

  return {
    game: "maimai",
    songTitle: score.song_name || "未知曲目",
    difficulty: getMaimaiDifficultyLabel(levelIndex),
    difficultyIndex: levelIndex,
    level: score.level || "?",
    chartType: score.type ? score.type.toUpperCase() : undefined,
    score: Number(score.dx_score ?? 0),
    rating: Math.floor(Number(score.dx_rating ?? 0)),
    achievementRate:
      typeof score.achievements === "number" ? score.achievements : undefined,
    dxScore: typeof score.dx_score === "number" ? score.dx_score : undefined,
    comboStatus: formatComboStatus(score.fc),
    syncStatus: formatComboStatus(score.fs),
    songId: score.id,
  };
}

function normalizeChunithmScore(
  score: LxnsChunithmScore
): NormalizedLxnsRecord {
  const levelIndex = Number(score.level_index ?? 0);

  return {
    game: "chunithm",
    songTitle: score.song_name || "未知曲目",
    difficulty: getChunithmDifficultyLabel(levelIndex),
    difficultyIndex: levelIndex,
    level: score.level || "?",
    score: Number(score.score ?? 0),
    rating: Number((Number(score.rating ?? 0)).toFixed(2)),
    comboStatus: formatComboStatus(score.full_combo),
    syncStatus: formatComboStatus(score.full_chain),
    songId: score.id,
  };
}

export function normalizeLxnsMaimaiScores(
  scores: LxnsMaimaiScore[] | null | undefined
): NormalizedLxnsRecord[] {
  if (!Array.isArray(scores)) return [];
  return scores
    .map(normalizeMaimaiScore)
    .sort(
      (a, b) =>
        b.rating - a.rating ||
        (b.achievementRate ?? 0) - (a.achievementRate ?? 0)
    );
}

export function normalizeLxnsChunithmScores(
  scores: LxnsChunithmScore[] | null | undefined
): NormalizedLxnsRecord[] {
  if (!Array.isArray(scores)) return [];
  return scores
    .map(normalizeChunithmScore)
    .sort((a, b) => b.rating - a.rating || b.score - a.score);
}
