export type ZoneId =
  | "A1"
  | "A2"
  | "A3"
  | "A4"
  | "A5"
  | "A6"
  | "A7"
  | "A8"
  | "C";

export type NoteType = "tap" | "hold" | "slide";

export type Judgment =
  | "critical-perfect"
  | "perfect"
  | "great"
  | "good"
  | "miss";

export type NoteStatus = "pending" | "holding" | "judged";

export interface ChartNote {
  id: string;
  type: NoteType;
  zone: ZoneId;
  time: number;
  duration: number;

  // Slide destination. Only used by Slide notes.
  endZone?: ZoneId;
}

export interface Chart {
  id: string;
  title: string;
  artist: string;
  bpm: number;
  offset: number;
  notes: ChartNote[];
}

export interface NoteResult {
  noteId: string;
  judgment: Judgment;
  offset: number;
  zone: ZoneId;
}