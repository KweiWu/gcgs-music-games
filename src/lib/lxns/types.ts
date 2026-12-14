/** 落雪 API v0 通用外层结构 */
export interface LxnsApiEnvelope<T> {
  success?: boolean;
  code?: number;
  message?: string;
  data?: T;
}

/** 落雪用户资料 */
export interface LxnsUserProfile {
  id?: number | string;
  name?: string;
  permission?: number;
  email?: string;
  qq?: number | string;
}

/** 落雪 maimai DX 玩家信息 */
export interface LxnsMaimaiPlayer {
  name?: string;
  rating?: number;
  friend_code?: number;
  course_rank?: number;
  class_rank?: number;
  star?: number;
}

/** 落雪 maimai DX 单条成绩 */
export interface LxnsMaimaiScore {
  id?: number;
  song_name?: string;
  level?: string;
  level_index?: number;
  achievements?: number;
  fc?: string | null;
  fs?: string | null;
  dx_score?: number;
  dx_rating?: number;
  rate?: string;
  type?: string;
}

/** 落雪 CHUNITHM 玩家信息 */
export interface LxnsChunithmPlayer {
  name?: string;
  rating?: number;
  friend_code?: number;
  over_power?: number;
}

/** 落雪 CHUNITHM 单条成绩 */
export interface LxnsChunithmScore {
  id?: number;
  song_name?: string;
  level?: string;
  level_index?: number;
  score?: number;
  rating?: number;
  over_power?: number;
  clear?: string | null;
  full_combo?: string | null;
  full_chain?: string | null;
  rank?: number;
}

export type LxnsGame = "maimai" | "chunithm";

/** 统一成绩格式（与水鱼预览结构保持一致） */
export interface NormalizedLxnsRecord {
  game: LxnsGame;
  songTitle: string;
  difficulty: string;
  difficultyIndex: number;
  level: string;
  chartType?: string;
  score: number;
  rating: number;
  achievementRate?: number;
  dxScore?: number;
  comboStatus?: string;
  syncStatus?: string;
  songId?: number;
}
