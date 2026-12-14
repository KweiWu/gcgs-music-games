import "server-only";

import type {
  WaterfishMaimaiResponse,
  WaterfishChunithmResponse,
  WaterfishMaimaiRecord,
  WaterfishChunithmRecord,
  NormalizedWaterfishRecord,
} from "./types";

function formatStatus(value?: string | null): string {
  if (!value) return "";
  return value.toUpperCase();
}

function normalizeMaimaiRecord(
  record: WaterfishMaimaiRecord
): NormalizedWaterfishRecord {
  return {
    game: "maimai",
    songTitle: record.title || "未知曲目",
    difficulty: record.level_label || `LEVEL_${record.level_index ?? 0}`,
    difficultyIndex: Number(record.level_index ?? 0),
    level: record.level || "?",
    chartType: record.type ? record.type.toUpperCase() : undefined,

    // maimai DX：DX Score 是整数分数，RA 是 Rating。
    score: Number(record.dxScore ?? 0),
    rating: Math.floor(Number(record.ra ?? 0)),

    chartConstant: Number(record.ds ?? 0),
    achievementRate:
      typeof record.achievements === "number" ? record.achievements : undefined,
    dxScore: typeof record.dxScore === "number" ? record.dxScore : undefined,
    comboStatus: formatStatus(record.fc),
    syncStatus: formatStatus(record.fs),
    songId: record.song_id,
  };
}

function normalizeChunithmRecord(
  record: WaterfishChunithmRecord
): NormalizedWaterfishRecord {
  return {
    game: "chunithm",
    songTitle: record.title || "未知曲目",
    difficulty: record.level_label || `LEVEL_${record.level_index ?? 0}`,
    difficultyIndex: Number(record.level_index ?? 0),
    level: record.level || "?",

    // CHUNITHM：原始 SCORE 是整数分数，RA 是 Rating。
    score: Number(record.score ?? 0),
    rating: Number(Number(record.ra ?? 0).toFixed(2)),

    chartConstant: Number(record.ds ?? 0),
    comboStatus: formatStatus(record.fc),
    chartId: record.cid,
    songId: record.mid,
  };
}

/** 转换完整 maimai DX 成绩（按单曲 Rating 降序） */
export function normalizeMaimaiRecords(
  response: WaterfishMaimaiResponse | null | undefined
): NormalizedWaterfishRecord[] {
  const list = Array.isArray(response?.records) ? response.records : [];
  return list
    .map(normalizeMaimaiRecord)
    .sort((a, b) => b.rating - a.rating || (b.achievementRate ?? 0) - (a.achievementRate ?? 0));
}

/** 转换完整 CHUNITHM 成绩（兼容数组和 { best, r10 } 两种格式，合并去重后按 Rating 降序） */
export function normalizeChunithmRecords(
  response: WaterfishChunithmResponse | null | undefined
): NormalizedWaterfishRecord[] {
  const raw = response?.records;
  let list: WaterfishChunithmRecord[];

  if (Array.isArray(raw)) {
    list = raw;
  } else if (raw && typeof raw === "object") {
    const combined = [
      ...(Array.isArray(raw.best) ? raw.best : []),
      ...(Array.isArray(raw.r10) ? raw.r10 : []),
    ];
    const deduped = new Map<string, WaterfishChunithmRecord>();
    for (const item of combined) {
      const key =
        item.cid !== undefined && item.cid !== null && String(item.cid) !== ""
          ? `cid:${item.cid}`
          : `mid:${item.mid}:${item.level_index}`;
      const existing = deduped.get(key);
      if (!existing || Number(item.score ?? 0) > Number(existing.score ?? 0)) {
        deduped.set(key, item);
      }
    }
    list = Array.from(deduped.values());
  } else {
    list = [];
  }

  return list
    .map(normalizeChunithmRecord)
    .sort((a, b) => b.rating - a.rating || b.score - a.score);
}

/** 同时转换两个游戏的成绩 */
export function normalizeAllWaterfishRecords(
  maimai: WaterfishMaimaiResponse | null | undefined,
  chunithm: WaterfishChunithmResponse | null | undefined
): NormalizedWaterfishRecord[] {
  return [
    ...normalizeMaimaiRecords(maimai),
    ...normalizeChunithmRecords(chunithm),
  ];
}
