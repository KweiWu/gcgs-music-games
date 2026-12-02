import "server-only";

import type {
  WaterfishMaimaiResponse,
  WaterfishChunithmResponse,
  WaterfishMaimaiRecord,
  WaterfishChunithmRecord,
  NormalizedWaterfishRecord,
} from "./types";

function normalizeMaimaiRecord(
  record: WaterfishMaimaiRecord
): NormalizedWaterfishRecord {
  return {
    game: "maimai",
    songTitle: record.title,
    difficulty: record.level_label || `LEVEL_${record.level_index}`,
    difficultyIndex: record.level_index,

    // maimai DX：DX Score 是整数分数，RA 是 Rating。
    score: record.dxScore,
    rating: record.ra,

    chartConstant: record.ds,
    achievementRate: record.achievements,
    dxScore: record.dxScore,
    comboStatus: record.fc,
    syncStatus: record.fs,
    songId: record.song_id,
  };
}

function normalizeChunithmRecord(
  record: WaterfishChunithmRecord
): NormalizedWaterfishRecord {
  return {
    game: "chunithm",
    songTitle: record.title,
    difficulty: record.level_label || `LEVEL_${record.level_index}`,
    difficultyIndex: record.level_index,

    // CHUNITHM：原始 SCORE 是整数分数，RA 是 Rating。
    score: record.score,
    rating: record.ra,

    chartConstant: record.ds,
    comboStatus: record.fc,
    chartId: record.cid,
    songId: record.mid,
  };
}

/** 转换完整 maimai DX 成绩 */
export function normalizeMaimaiRecords(
  response: WaterfishMaimaiResponse
): NormalizedWaterfishRecord[] {
  return response.records.map(normalizeMaimaiRecord);
}

/** 转换完整 CHUNITHM 成绩（使用 best 成绩列表） */
export function normalizeChunithmRecords(
  response: WaterfishChunithmResponse
): NormalizedWaterfishRecord[] {
  return response.records.best.map(normalizeChunithmRecord);
}

/** 同时转换两个游戏的成绩 */
export function normalizeAllWaterfishRecords(
  maimai: WaterfishMaimaiResponse,
  chunithm: WaterfishChunithmResponse
): NormalizedWaterfishRecord[] {
  return [
    ...normalizeMaimaiRecords(maimai),
    ...normalizeChunithmRecords(chunithm),
  ];
}
