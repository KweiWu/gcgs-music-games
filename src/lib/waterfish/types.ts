/** 水鱼 maimai DX 单条成绩 */
export interface WaterfishMaimaiRecord {
  song_id: number;
  title: string;
  type: "DX" | "SD" | string;
  level_index: number;
  level_label: string;
  level: string;
  ds: number;
  achievements: number;
  dxScore: number;
  ra: number;
  rate: string;
  fc: string;
  fs: string;
}

/** 水鱼 maimai DX 完整成绩 */
export interface WaterfishMaimaiResponse {
  username: string;
  nickname: string;
  rating: number;
  additional_rating: number;
  plate: string;
  records: WaterfishMaimaiRecord[];
}

/** 水鱼 CHUNITHM 单条成绩 */
export interface WaterfishChunithmRecord {
  cid: string | number;
  mid: number;
  title: string;
  level_index: number;
  level_label: string;
  level: string;
  ds: number;
  score: number;
  ra: number;
  fc: string;
}

/** 水鱼 CHUNITHM 完整成绩 */
export interface WaterfishChunithmResponse {
  username: string;
  nickname: string;
  rating: number;
  records?:
    | WaterfishChunithmRecord[]
    | {
        best?: WaterfishChunithmRecord[] | null;
        r10?: WaterfishChunithmRecord[] | null;
      }
    | null;
}

/** 游戏来源 */
export type WaterfishGame = "maimai" | "chunithm";

/** 统一成绩格式，供后续转换和审核流程使用 */
export interface NormalizedWaterfishRecord {
  game: WaterfishGame;
  songTitle: string;
  difficulty: string;
  difficultyIndex: number;
  level: string;
  chartType?: string;
  score: number;
  rating: number;
  chartConstant: number;
  achievementRate?: number;
  dxScore?: number;
  comboStatus?: string;
  syncStatus?: string;
  chartId?: string | number;
  songId?: number;
}
