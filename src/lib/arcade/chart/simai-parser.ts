import type {
  Chart,
  ChartNote,
  SlideSegment,
  SlideShape,
  ZoneId,
} from "../types";

/**
 * Simai / maidata.txt parser (AstroDX, MajdataView, etc.).
 *
 * Supported:
 *   - Header fields: &title, &artist, &first, &first_N, &wholebpm,
 *     &inote_N, &lv_N, &des_N
 *   - (bpm) changes, {division} and {#seconds} step changes
 *   - Each notes via "/" and two-digit shorthand ("15"), pseudo-each "`"
 *   - Tap, Break (b), EX (x), star tap ($), Hold (h[...])
 *   - Slides: - ^ < > v p q pp qq s z w V, chains (1-3-5[4:1]),
 *     per-segment durations (1-3[8:1]-5[8:1]), multiple slides from one
 *     star (1-5[4:1]*-3[4:1]) and all duration formats
 *     ([4:1], [160#4:1], [#1.5], [2##1.5], [2##4:1], [2##160#4:1])
 *   - Touch A1-A8, B1-B8, C / C1 / C2, D1-D8, E1-E8 (with `f` firework)
 *     and Touch Hold (`h[...]`) are supported.
 *
 * s / z / w slides are approximated as straight lines.
 */

export interface MaidataLevel {
  index: number;
  name: string;
  level: string;
  designer: string;
  first: number;
  text: string;
}

export interface Maidata {
  title: string;
  artist: string;
  first: number;
  wholeBpm: number | null;
  levels: MaidataLevel[];
  fields: Record<string, string>;
}

export interface SimaiParseOptions {
  id: string;
  title: string;
  artist: string;
  // Seconds from the start of the audio to the first beat of the chart.
  first: number;
  wholeBpm?: number | null;
  // Silence (ms) before the audio starts, so the first notes can approach.
  leadInMs?: number;
}

export interface SimaiParseResult {
  chart: Chart;
  skipped: number;
  warnings: string[];
}

export const DIFFICULTY_NAMES: Record<number, string> = {
  1: "EASY",
  2: "BASIC",
  3: "ADVANCED",
  4: "EXPERT",
  5: "MASTER",
  6: "Re:MASTER",
  7: "UTAGE",
};

const DEFAULT_LEAD_IN_MS = 2500;
const PSEUDO_EACH_GAP_MS = 12;

const BUTTONS: ZoneId[] = [
  "A1",
  "A2",
  "A3",
  "A4",
  "A5",
  "A6",
  "A7",
  "A8",
];

function toNumber(value: string | undefined): number | null {
  if (value === undefined) return null;
  const parsed = Number.parseFloat(value);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseMaidata(source: string): Maidata {
  const text = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const fields: Record<string, string> = {};

  // Every field starts with "&" at the beginning of a line; values may
  // span multiple lines (the chart bodies always do).
  const parts = `\n${text}`.split(/\n&/);

  for (const part of parts.slice(1)) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;

    const key = part.slice(0, eq).trim().toLowerCase();
    fields[key] = part.slice(eq + 1).trim();
  }

  const first = toNumber(fields.first) ?? 0;
  const levels: MaidataLevel[] = [];

  for (let index = 1; index <= 7; index += 1) {
    const chartText = fields[`inote_${index}`];

    if (!chartText || !/[1-8A-E]/.test(chartText)) continue;

    levels.push({
      index,
      name: DIFFICULTY_NAMES[index] ?? `LEVEL ${index}`,
      level: fields[`lv_${index}`] ?? "",
      designer: fields[`des_${index}`] ?? fields.des ?? "",
      first: toNumber(fields[`first_${index}`]) ?? first,
      text: chartText,
    });
  }

  return {
    title: fields.title ?? "Untitled",
    artist: fields.artist ?? "Unknown",
    first,
    wholeBpm: toNumber(fields.wholebpm),
    levels,
    fields,
  };
}

interface DurationSpec {
  wait: number;
  move: number;
}

function parseRatio(spec: string, bpm: number): number | null {
  const [divText, countText] = spec.split(":");
  const division = toNumber(divText);
  const count = toNumber(countText);

  if (!division || count === null || bpm <= 0) return null;

  return (60000 / bpm) * (4 / division) * count;
}

function parseMove(spec: string, bpm: number): number | null {
  if (spec.includes(":")) {
    if (spec.includes("#")) {
      const [bpmText, ratio] = spec.split("#");
      const localBpm = toNumber(bpmText) ?? bpm;
      return parseRatio(ratio, localBpm);
    }

    return parseRatio(spec, bpm);
  }

  const seconds = toNumber(spec.replace("#", ""));
  return seconds === null ? null : seconds * 1000;
}

/** Parses the contents of a [...] duration block. */
function parseDuration(spec: string, bpm: number): DurationSpec | null {
  const beat = 60000 / bpm;

  if (spec.includes("##")) {
    const [waitText, moveText] = spec.split("##");
    const waitSeconds = toNumber(waitText);
    const move = parseMove(moveText, bpm);

    if (move === null) return null;

    return {
      wait: waitSeconds === null ? beat : waitSeconds * 1000,
      move,
    };
  }

  if (spec.includes("#")) {
    const [bpmText, rest] = spec.split("#");

    if (bpmText === "") {
      const seconds = toNumber(rest);
      return seconds === null
        ? null
        : { wait: beat, move: seconds * 1000 };
    }

    const localBpm = toNumber(bpmText);
    if (!localBpm) return null;

    const move = rest.includes(":")
      ? parseRatio(rest, localBpm)
      : (toNumber(rest) ?? Number.NaN) * 1000;

    if (move === null || !Number.isFinite(move)) return null;

    return { wait: 60000 / localBpm, move };
  }

  const move = parseRatio(spec, bpm);
  return move === null ? null : { wait: beat, move };
}

function buttonZone(digit: string): ZoneId | null {
  const index = Number.parseInt(digit, 10);
  return index >= 1 && index <= 8 ? BUTTONS[index - 1] : null;
}

function buttonIndex(zone: ZoneId): number {
  return BUTTONS.indexOf(zone) + 1;
}

/** Resolves simai arc characters to a screen rotation direction. */
function resolveArc(
  symbol: string,
  from: ZoneId,
  to: ZoneId
): SlideShape {
  const start = buttonIndex(from);
  const end = buttonIndex(to);

  switch (symbol) {
    case "^": {
      const diff = (end - start + 8) % 8;
      return diff > 4 ? "arc-ccw" : "arc-cw";
    }
    case ">":
      // ">" turns right when starting from the upper half (7, 8, 1, 2).
      return [7, 8, 1, 2].includes(start) ? "arc-cw" : "arc-ccw";
    case "<":
      return [7, 8, 1, 2].includes(start) ? "arc-ccw" : "arc-cw";
    case "p":
    case "pp":
      return "arc-ccw";
    case "q":
    case "qq":
      return "arc-cw";
    default:
      return "straight";
  }
}

interface ParsedSlideBody {
  segments: SlideSegment[];
  wait: number;
  move: number;
  isBreak: boolean;
}

const SLIDE_SYMBOLS = ["pp", "qq", "-", "^", "<", ">", "v", "p", "q", "s", "z", "w", "V"];

function parseSlideBody(
  body: string,
  startZone: ZoneId,
  bpm: number
): ParsedSlideBody | null {
  const segments: SlideSegment[] = [];
  let current = startZone;
  let wait: number | null = null;
  let move = 0;
  let hasDuration = false;
  let isBreak = false;
  let pos = 0;

  while (pos < body.length) {
    const char = body[pos];

    if (char === "[") {
      const close = body.indexOf("]", pos);
      if (close < 0) return null;

      const duration = parseDuration(body.slice(pos + 1, close), bpm);
      if (!duration) return null;

      if (wait === null) wait = duration.wait;
      move += duration.move;
      hasDuration = true;
      pos = close + 1;
      continue;
    }

    if (char === "b") {
      isBreak = true;
      pos += 1;
      continue;
    }

    if ("x$@?!".includes(char)) {
      pos += 1;
      continue;
    }

    const symbol = SLIDE_SYMBOLS.find((item) => body.startsWith(item, pos));
    if (!symbol) return null;

    pos += symbol.length;

    if (symbol === "V") {
      const middle = buttonZone(body[pos] ?? "");
      const end = buttonZone(body[pos + 1] ?? "");
      if (!middle || !end) return null;

      segments.push(
        { from: current, to: middle, shape: "straight" },
        { from: middle, to: end, shape: "straight" }
      );
      current = end;
      pos += 2;
      continue;
    }

    const end = buttonZone(body[pos] ?? "");
    if (!end) return null;
    pos += 1;

    if (symbol === "v") {
      segments.push(
        { from: current, to: "C", shape: "straight" },
        { from: "C", to: end, shape: "straight" }
      );
    } else {
      segments.push({
        from: current,
        to: end,
        shape: resolveArc(symbol, current, end),
      });
    }

    current = end;
  }

  if (!hasDuration || segments.length === 0 || wait === null) {
    return null;
  }

  return { segments, wait, move, isBreak };
}

interface NoteContext {
  time: number;
  bpm: number;
  nextId: () => string;
}

interface NoteTokenResult {
  notes: ChartNote[];
  skipped: number;
}

function parseTouchToken(token: string, ctx: NoteContext): NoteTokenResult {
  const match = token.match(/^([A-E])([1-8])?(.*)$/);
  if (!match) {
    return { notes: [], skipped: 1 };
  }

  const group = match[1];
  const index = match[2];
  const rest = match[3] ?? "";

  let zone: ZoneId;

  if (group === "C") {
    zone = "C";
  } else if (index && ["A", "B", "D", "E"].includes(group)) {
    zone = `${group}${index}` as ZoneId;
  } else {
    return { notes: [], skipped: 1 };
  }

  const modifiers = rest.replace(/\[[^\]]*\]/g, "");
  const isFirework = modifiers.includes("f");
  const holdMatch = rest.match(/h\[([^\]]+)\]/);

  if (holdMatch) {
    const duration = parseDuration(holdMatch[1], ctx.bpm);

    if (duration && duration.move > 0) {
      return {
        notes: [
          {
            id: ctx.nextId(),
            type: "hold",
            zone,
            time: ctx.time,
            duration: duration.move,
            isFirework,
          },
        ],
        skipped: 0,
      };
    }
  }

  return {
    notes: [
      {
        id: ctx.nextId(),
        type: "touch",
        zone,
        time: ctx.time,
        duration: 0,
        isFirework,
      },
    ],
    skipped: 0,
  };
}

function parseButtonToken(token: string, ctx: NoteContext): NoteTokenResult {
  const zone = buttonZone(token[0]);
  if (!zone) return { notes: [], skipped: 1 };

  let pos = 1;
  let isBreak = false;
  let isEx = false;

  // Modifiers that may precede a hold / slide marker.
  while (pos < token.length && "bx$@?!".includes(token[pos])) {
    if (token[pos] === "b") isBreak = true;
    if (token[pos] === "x") isEx = true;
    pos += 1;
  }

  const rest = token.slice(pos);

  // Hold
  if (rest.startsWith("h")) {
    if (/b/.test(rest.replace(/\[[^\]]*\]/g, ""))) isBreak = true;
    if (/x/.test(rest.replace(/\[[^\]]*\]/g, ""))) isEx = true;

    const bracket = rest.match(/\[([^\]]+)\]/);
    const duration = bracket ? parseDuration(bracket[1], ctx.bpm) : null;

    if (!duration || duration.move <= 0) {
      return {
        notes: [
          {
            id: ctx.nextId(),
            type: "tap",
            zone,
            time: ctx.time,
            duration: 0,
            isBreak,
            isEx,
          },
        ],
        skipped: 0,
      };
    }

    return {
      notes: [
        {
          id: ctx.nextId(),
          type: "hold",
          zone,
          time: ctx.time,
          duration: duration.move,
          isBreak,
          isEx,
        },
      ],
      skipped: 0,
    };
  }

  // Plain tap
  if (rest.length === 0) {
    return {
      notes: [
        {
          id: ctx.nextId(),
          type: "tap",
          zone,
          time: ctx.time,
          duration: 0,
          isBreak,
          isEx,
        },
      ],
      skipped: 0,
    };
  }

  // Slide(s): "1-5[4:1]*-3[4:1]" shares a single star.
  const notes: ChartNote[] = [];
  let skipped = 0;

  for (const body of rest.split("*")) {
    if (!body) continue;

    const parsed = parseSlideBody(body, zone, ctx.bpm);

    if (!parsed) {
      skipped += 1;
      continue;
    }

    const last = parsed.segments[parsed.segments.length - 1];

    notes.push({
      id: ctx.nextId(),
      type: "slide",
      zone,
      endZone: last.to,
      slideShape: parsed.segments[0].shape,
      slideSegments: parsed.segments,
      slideDelay: parsed.wait,
      time: ctx.time,
      duration: parsed.wait + parsed.move,
      isBreak: isBreak || parsed.isBreak,
      isEx,
    });
  }

  return { notes, skipped };
}

function parseNoteToken(token: string, ctx: NoteContext): NoteTokenResult {
  if (!token) return { notes: [], skipped: 0 };

  if (/^[A-E]/.test(token)) {
    return parseTouchToken(token, ctx);
  }

  if (/^[1-8]/.test(token)) {
    return parseButtonToken(token, ctx);
  }

  return { notes: [], skipped: 1 };
}

function stripComments(text: string): string {
  return text
    .split(/\r?\n/)
    .map((line) => {
      const index = line.indexOf("||");
      return index >= 0 ? line.slice(0, index) : line;
    })
    .join("");
}

export function parseSimaiChart(
  chartText: string,
  options: SimaiParseOptions
): SimaiParseResult {
  const body = stripComments(chartText).replace(/\s+/g, "");
  const warnings: string[] = [];
  const notes: ChartNote[] = [];

  let bpm = options.wholeBpm && options.wholeBpm > 0 ? options.wholeBpm : 0;
  let initialBpm = bpm;
  let division = 4;
  let absoluteStepMs: number | null = null;
  let time = 0;
  let group = "";
  let skipped = 0;
  let idCounter = 0;

  const nextId = () => {
    idCounter += 1;
    return `s${idCounter.toString().padStart(4, "0")}`;
  };

  const flushGroup = () => {
    if (!group) return;

    if (bpm <= 0) {
      warnings.push("谱面在设置 BPM 之前出现了音符，已使用 120 BPM。");
      bpm = 120;
      if (!initialBpm) initialBpm = bpm;
    }

    // Pseudo-each "`" pieces are offset slightly so they are not gold.
    const pseudoParts = group.split("`");

    pseudoParts.forEach((pseudoPart, pseudoIndex) => {
      const partTime = time + pseudoIndex * PSEUDO_EACH_GAP_MS;
      let tokens = pseudoPart.split("/").filter(Boolean);

      // Two-digit shorthand: "15" == "1/5".
      if (tokens.length === 1 && /^[1-8]{2,}$/.test(tokens[0])) {
        tokens = tokens[0].split("");
      }

      for (const token of tokens) {
        const result = parseNoteToken(token, {
          time: partTime,
          bpm,
          nextId,
        });

        notes.push(...result.notes);
        skipped += result.skipped;
      }
    });

    group = "";
  };

  const stepMs = () => {
    if (absoluteStepMs !== null) return absoluteStepMs;
    return (60000 / (bpm || 120)) * (4 / division);
  };

  let pos = 0;

  while (pos < body.length) {
    const char = body[pos];

    if (char === "(") {
      const close = body.indexOf(")", pos);
      if (close < 0) break;

      const value = toNumber(body.slice(pos + 1, close));
      if (value && value > 0) {
        bpm = value;
        if (!initialBpm) initialBpm = value;
      }

      pos = close + 1;
      continue;
    }

    if (char === "{") {
      const close = body.indexOf("}", pos);
      if (close < 0) break;

      const content = body.slice(pos + 1, close);

      if (content.startsWith("#")) {
        const seconds = toNumber(content.slice(1));
        absoluteStepMs = seconds !== null ? seconds * 1000 : null;
      } else {
        const value = toNumber(content);
        if (value && value > 0) {
          division = value;
          absoluteStepMs = null;
        }
      }

      pos = close + 1;
      continue;
    }

    if (char === "[") {
      // Copy duration blocks verbatim (they may contain ":" / "#").
      const close = body.indexOf("]", pos);
      if (close < 0) break;

      group += body.slice(pos, close + 1);
      pos = close + 1;
      continue;
    }

    if (char === ",") {
      flushGroup();
      time += stepMs();
      pos += 1;
      continue;
    }

    // "E" ends the chart unless it is an E-sensor touch (E1 … E8).
    if (char === "E" && !/[1-8]/.test(body[pos + 1] ?? "")) {
      break;
    }

    group += char;
    pos += 1;
  }

  flushGroup();

  notes.sort((a, b) => a.time - b.time);

  if (skipped > 0) {
    warnings.push(
      `${skipped} 个音符使用了暂未识别的 Simai 语法，已跳过。`
    );
  }

  const leadIn = options.leadInMs ?? DEFAULT_LEAD_IN_MS;

  return {
    chart: {
      id: options.id,
      title: options.title,
      artist: options.artist,
      bpm: initialBpm || 120,
      offset: leadIn + options.first * 1000,
      audioStartMs: leadIn,
      notes,
    },
    skipped,
    warnings,
  };
}
