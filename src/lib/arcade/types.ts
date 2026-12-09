export type OuterZoneId =
  | "A1"
  | "A2"
  | "A3"
  | "A4"
  | "A5"
  | "A6"
  | "A7"
  | "A8";

export type ZoneId =
  | OuterZoneId
  | "B1"
  | "B2"
  | "B3"
  | "B4"
  | "B5"
  | "B6"
  | "B7"
  | "B8"
  | "D1"
  | "D2"
  | "D3"
  | "D4"
  | "D5"
  | "D6"
  | "D7"
  | "D8"
  | "E1"
  | "E2"
  | "E3"
  | "E4"
  | "E5"
  | "E6"
  | "E7"
  | "E8"
  | "C";

export type NoteType = "tap" | "hold" | "slide" | "touch";

export type Judgment =
  | "critical-perfect"
  | "perfect"
  | "great"
  | "good"
  | "miss";

export type NoteStatus = "pending" | "holding" | "judged";

export type MaimaiRank =
  | "SSS+"
  | "SSS"
  | "SS+"
  | "SS"
  | "S+"
  | "S"
  | "AAA"
  | "AA"
  | "A"
  | "BBB"
  | "BB"
  | "B"
  | "C"
  | "D";

export type SlideShape = "straight" | "arc-cw" | "arc-ccw";

// One leg of a (possibly chained) Slide path. `C` is only used as an
// intermediate waypoint (e.g. simai `v` slides pass through the center).
export interface SlideSegment {
  from: ZoneId;
  to: ZoneId;
  shape: SlideShape;
}

export interface ChartNote {
  id: string;
  type: NoteType;
  zone: ZoneId;
  time: number;
  duration: number;

  // Slide destination. Only used by Slide notes.
  endZone?: ZoneId;
  slideShape?: SlideShape;
  // Chained / compound slide path. Overrides `slideShape` when present.
  slideSegments?: SlideSegment[];
  // Wait time (ms) between the star tap and the star starting to move.
  // `duration` = slideDelay + movement time.
  slideDelay?: number;

  // Optional maimai DX note modifiers.
  isBreak?: boolean;
  isEx?: boolean;
  isFirework?: boolean;
}

export interface Chart {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  offset: number;
  notes: ChartNote[];

  // Clock time (ms) at which the backing track starts playing.
  // Used to give imported charts a lead-in before the music starts.
  audioStartMs?: number;
}

export interface NoteResult {
  noteId: string;
  judgment: Judgment;
  offset: number;
  zone: ZoneId;
}