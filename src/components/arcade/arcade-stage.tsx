
"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { PointerEvent } from "react";

import type {
  Chart,
  Judgment,
  MaimaiRank,
  ZoneId,
} from "@/lib/arcade/types";

import { TEST_CHART } from "@/lib/arcade/chart/test-chart";
import { GameClock } from "@/lib/arcade/engine/game-clock";
import {
  calculateJudgment,
  calculateMaimaiAchievement,
  getEachNoteIds,
  getMaimaiRank,
  getTimingBias,
  type TimingBias,
} from "@/lib/arcade/engine/judgment-engine";
import {
  getSlidePath,
  getSlideProgress,
  getSlideSamplePoints,
  isPointNearZone,
  SLIDE_ZONES,
} from "@/lib/arcade/engine/slide-engine";

export type KeyPreset = "ring" | "rows";

export interface ArcadeSettings {
  noteSpeed: number;
  audioOffsetMs: number;
  bgDim: number;
  keyPreset: KeyPreset;
}

export const DEFAULT_ARCADE_SETTINGS: ArcadeSettings = {
  noteSpeed: 5.0,
  audioOffsetMs: 0,
  bgDim: 0.75,
  keyPreset: "ring",
};

const OUTER_ZONE_IDS: ZoneId[] = [
  "A1",
  "A2",
  "A3",
  "A4",
  "A5",
  "A6",
  "A7",
  "A8",
];

const KEY_LABELS: Record<KeyPreset, Record<string, string>> = {
  ring: {
    A1: "E",
    A2: "D",
    A3: "C",
    A4: "X",
    A5: "Z",
    A6: "A",
    A7: "Q",
    A8: "W",
    C: "SPACE / S",
  },
  rows: {
    A1: "Q",
    A2: "W",
    A3: "E",
    A4: "R",
    A5: "U",
    A6: "I",
    A7: "O",
    A8: "P",
    C: "SPACE",
  },
};

const KEY_MAPS: Record<KeyPreset, Record<string, ZoneId>> = {
  ring: {
    e: "A1",
    d: "A2",
    c: "A3",
    x: "A4",
    z: "A5",
    a: "A6",
    q: "A7",
    w: "A8",
    s: "C",
    " ": "C",
  },
  rows: {
    q: "A1",
    w: "A2",
    e: "A3",
    r: "A4",
    u: "A5",
    i: "A6",
    o: "A7",
    p: "A8",
    " ": "C",
  },
};

const JUDGMENT_WINDOW = 150;
const HOLD_TAIL_FORGIVE_MS = 180;
const SLIDE_END_EARLY_WINDOW = 250;
const SLIDE_END_LATE_WINDOW = 280;

/** Builds an SVG arc-annulus sector path in 0..100 viewBox coordinates. */
function describeArcSector(
  cx: number,
  cy: number,
  innerR: number,
  outerR: number,
  startDeg: number,
  endDeg: number
) {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const x1 = cx + outerR * Math.cos(toRad(startDeg));
  const y1 = cy + outerR * Math.sin(toRad(startDeg));
  const x2 = cx + outerR * Math.cos(toRad(endDeg));
  const y2 = cy + outerR * Math.sin(toRad(endDeg));
  const x3 = cx + innerR * Math.cos(toRad(endDeg));
  const y3 = cy + innerR * Math.sin(toRad(endDeg));
  const x4 = cx + innerR * Math.cos(toRad(startDeg));
  const y4 = cy + innerR * Math.sin(toRad(startDeg));

  return [
    `M ${x1.toFixed(2)} ${y1.toFixed(2)}`,
    `A ${outerR} ${outerR} 0 0 1 ${x2.toFixed(2)} ${y2.toFixed(2)}`,
    `L ${x3.toFixed(2)} ${y3.toFixed(2)}`,
    `A ${innerR} ${innerR} 0 0 0 ${x4.toFixed(2)} ${y4.toFixed(2)}`,
    "Z",
  ].join(" ");
}

const OUTER_BEZEL_SECTORS = OUTER_ZONE_IDS.map((id, index) => {
  const centerDeg = -67.5 + index * 45;
  const rad = (centerDeg * Math.PI) / 180;
  return {
    id,
    num: index + 1,
    centerDeg,
    path: describeArcSector(50, 50, 39.2, 49.4, centerDeg - 21, centerDeg + 21),
    labelX: 50 + 44.3 * Math.cos(rad),
    labelY: 50 + 44.3 * Math.sin(rad),
    dotX: 50 + 38.8 * Math.cos(rad),
    dotY: 50 + 38.8 * Math.sin(rad),
  };
});

function matchesInputZone(
  noteZone: ZoneId,
  inputZone: ZoneId,
  noteType: string
): boolean {
  if (noteZone === inputZone) return true;

  // Keyboard / outer button presses also cover inner B/D/E Touch sensors
  // in the same numbered sector so Touch-heavy charts stay playable.
  if (
    (noteType === "touch" || noteType === "hold") &&
    inputZone.startsWith("A") &&
    noteZone.length === 2 &&
    noteZone[1] === inputZone[1]
  ) {
    return true;
  }

  return false;
}

function buildChartData(chart: Chart) {
  const notes = chart.notes;

  return {
    chart,
    tapNotes: notes.filter((note) => note.type === "tap"),
    holdNotes: notes.filter((note) => note.type === "hold"),
    slideNotes: notes.filter((note) => note.type === "slide"),
    touchNotes: notes.filter((note) => note.type === "touch"),
    notes,
    total: notes.length,
    eachIds: getEachNoteIds(notes),
    beatMs: 60000 / (chart.bpm || 120),
    lastNoteEnd: notes.reduce(
      (max, note) => Math.max(max, note.time + note.duration),
      0
    ),
  };
}

export interface ArcadeStageProps {
  chart?: Chart;
  audioBuffer?: AudioBuffer | null;
  coverUrl?: string | null;
  subtitle?: string;
  settings?: ArcadeSettings;
}

interface HitEffect {
  id: string;
  zone: ZoneId;
  judgment: Judgment;
  bias: TimingBias;
  isFirework?: boolean;
}

function judgmentColorClass(judgment: Judgment) {
  switch (judgment) {
    case "critical-perfect":
      return "text-amber-300 drop-shadow-[0_0_10px_rgba(252,211,77,0.8)]";
    case "perfect":
      return "text-orange-300 drop-shadow-[0_0_10px_rgba(253,186,116,0.75)]";
    case "great":
      return "text-pink-300 drop-shadow-[0_0_10px_rgba(244,114,182,0.7)]";
    case "good":
      return "text-emerald-300";
    default:
      return "text-slate-400";
  }
}

function rankBadgeStyle(rank: MaimaiRank) {
  if (rank === "SSS+" || rank === "SSS") {
    return "border-amber-300/60 bg-gradient-to-r from-amber-400/25 via-pink-400/20 to-cyan-400/25 text-amber-200 shadow-[0_0_24px_rgba(251,191,36,0.3)]";
  }
  if (rank === "SS+" || rank === "SS" || rank === "S+" || rank === "S") {
    return "border-amber-400/50 bg-amber-400/15 text-amber-300";
  }
  if (rank === "AAA" || rank === "AA" || rank === "A") {
    return "border-pink-400/40 bg-pink-400/15 text-pink-300";
  }
  return "border-slate-500/40 bg-slate-500/15 text-slate-300";
}

type GameStatus =
  | "idle"
  | "countdown"
  | "playing"
  | "paused"
  | "finished";

interface ActiveHold {
  noteId: string;
  zone: ZoneId;
  inputZone: ZoneId;
  judgment: Judgment;
  offset: number;
}

interface ActiveSlide {
  noteId: string;
  startZone: ZoneId;
  endZone: ZoneId;
  judgment: Judgment;
  source: string;
  pointerId: number | null;
  reachedEnd: boolean;
  reachedAt: number | null;
}

const INITIAL_JUDGMENTS: Record<Judgment, number> = {
  "critical-perfect": 0,
  perfect: 0,
  great: 0,
  good: 0,
  miss: 0,
};

const JUDGMENT_RANK: Record<Judgment, number> = {
  "critical-perfect": 5,
  perfect: 4,
  great: 3,
  good: 2,
  miss: 1,
};

function judgmentLabel(judgment: Judgment) {
  switch (judgment) {
    case "critical-perfect":
      return "CRITICAL PERFECT";
    case "perfect":
      return "PERFECT";
    case "great":
      return "GREAT";
    case "good":
      return "GOOD";
    default:
      return "MISS";
  }
}

/**
 * The stage is keyed by chart in its parent, so the chart, audio and all
 * derived data are fixed for the lifetime of one instance.
 */
export default function ArcadeStage({
  chart = TEST_CHART,
  audioBuffer = null,
  coverUrl = null,
  subtitle,
  settings = DEFAULT_ARCADE_SETTINGS,
}: ArcadeStageProps = {}) {
  const [chartData] = useState(() => buildChartData(chart));
  const {
    chart: ACTIVE_CHART,
    tapNotes: TAP_NOTES,
    holdNotes: HOLD_NOTES,
    slideNotes: SLIDE_NOTES,
    touchNotes: TOUCH_NOTES,
    notes: PLAYABLE_NOTES,
    total: TOTAL_NOTES,
    eachIds: EACH_NOTE_IDS,
    beatMs: BEAT_MS,
    lastNoteEnd: LAST_NOTE_END,
  } = chartData;

  const effectiveOffset = ACTIVE_CHART.offset + settings.audioOffsetMs;
  const approachTime = Math.max(350, Math.round(6000 / settings.noteSpeed));
  const touchApproachTime = Math.min(950, Math.round(approachTime * 0.72));
  const keyMap = KEY_MAPS[settings.keyPreset];
  const keyLabels = KEY_LABELS[settings.keyPreset];

  const [clock] = useState(() => {
    const instance = new GameClock();
    instance.setAudioBuffer(audioBuffer);
    instance.setAudioStartMs(chart.audioStartMs ?? 0);
    return instance;
  });

  const [status, setStatus] = useState<GameStatus>("idle");
  const [countdown, setCountdown] = useState(3);
  const [frameTime, setFrameTime] = useState(-ACTIVE_CHART.offset);

  const [activeZones, setActiveZones] = useState<ZoneId[]>([]);
  const [hitCount, setHitCount] = useState(0);
  const [missCount, setMissCount] = useState(0);
  const [judgedCount, setJudgedCount] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);

  const [judgments, setJudgments] =
    useState<Record<Judgment, number>>(INITIAL_JUDGMENTS);
  const [achievement, setAchievement] = useState(0);
  const [fastCount, setFastCount] = useState(0);
  const [lateCount, setLateCount] = useState(0);
  const [hitEffects, setHitEffects] = useState<HitEffect[]>([]);
  const [centerFeedback, setCenterFeedback] = useState<{
    judgment: Judgment;
    bias: TimingBias;
    seq: number;
  } | null>(null);

  const [lastJudgment, setLastJudgment] = useState("READY");
  const [lastInput, setLastInput] = useState("NONE");
  const [errorMessage, setErrorMessage] = useState("");

  const statusRef = useRef<GameStatus>("idle");

  const judgedNotesRef = useRef(new Set<string>());
  const judgedResultsRef = useRef(new Map<string, Judgment>());
  const feedbackSeqRef = useRef(0);

  const activeHoldsRef = useRef(
    new Map<string, ActiveHold>()
  );

  const activeSlidesRef = useRef(
    new Map<string, ActiveSlide>()
  );

  const pressedSourcesRef = useRef(
    new Map<ZoneId, Set<string>>()
  );

  const countdownTimerRef = useRef<number | null>(null);
  const countdownRemainingRef = useRef(3);

  const nextBeatRef = useRef(0);
  const comboRef = useRef(0);

  const arenaRef = useRef<HTMLDivElement | null>(null);
  const fieldRef = useRef<HTMLDivElement | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);

  useEffect(() => {
    function handleFullscreenChange() {
      setIsFullscreen(document.fullscreenElement === fieldRef.current);
    }

    document.addEventListener("fullscreenchange", handleFullscreenChange);
    return () => {
      document.removeEventListener(
        "fullscreenchange",
        handleFullscreenChange
      );
    };
  }, []);

  const toggleFullscreen = useCallback(async () => {
    const target = fieldRef.current;
    if (!target) return;

    try {
      if (document.fullscreenElement === target) {
        await document.exitFullscreen();
      } else if (target.requestFullscreen) {
        await target.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen permission errors.
    }
  }, []);

  statusRef.current = status;

  // Check whether a zone currently has any active input source.
  const isZonePressed = useCallback((zone: ZoneId) => {
    return (
      (pressedSourcesRef.current.get(zone)?.size ?? 0) > 0
    );
  }, []);

  // Clear all keyboard and pointer input sources.
  const clearPressedSources = useCallback(() => {
    pressedSourcesRef.current.clear();
    setActiveZones([]);
  }, []);

  // Spawn a short-lived visual hit effect and update center HUD feedback.
  const spawnHitFeedback = useCallback(
    (
      zone: ZoneId,
      judgment: Judgment,
      bias: TimingBias,
      isFirework = false
    ) => {
      feedbackSeqRef.current += 1;
      const seq = feedbackSeqRef.current;
      const effectId = `${zone}-${seq}`;

      setCenterFeedback({ judgment, bias, seq });
      setHitEffects((prev) => [
        ...prev.slice(-7),
        { id: effectId, zone, judgment, bias, isFirework },
      ]);

      window.setTimeout(() => {
        setHitEffects((prev) =>
          prev.filter((item) => item.id !== effectId)
        );
      }, isFirework ? 520 : 420);
    },
    []
  );

  // Register a successful note.
  const registerHit = useCallback(
    (
      noteId: string,
      zone: ZoneId,
      judgment: Judgment,
      offsetMs: number,
      isFirework = false
    ) => {
      const bias = getTimingBias(offsetMs, judgment);

      judgedResultsRef.current.set(noteId, judgment);
      setAchievement(
        calculateMaimaiAchievement(
          PLAYABLE_NOTES,
          judgedResultsRef.current
        )
      );

      if (bias === "fast") {
        setFastCount((value) => value + 1);
      } else if (bias === "late") {
        setLateCount((value) => value + 1);
      }

      setHitCount((value) => value + 1);
      setJudgedCount((value) => value + 1);

      setJudgments((current) => ({
        ...current,
        [judgment]: current[judgment] + 1,
      }));

      setLastJudgment(
        bias
          ? `${judgmentLabel(judgment)} (${bias.toUpperCase()})`
          : judgmentLabel(judgment)
      );

      spawnHitFeedback(zone, judgment, bias, isFirework);

      comboRef.current += 1;
      setCombo(comboRef.current);

      setMaxCombo((current) =>
        Math.max(current, comboRef.current)
      );
    },
    [PLAYABLE_NOTES, spawnHitFeedback]
  );

  // Register a miss.
  const registerMiss = useCallback(
    (noteId: string, zone: ZoneId) => {
      judgedResultsRef.current.set(noteId, "miss");
      setAchievement(
        calculateMaimaiAchievement(
          PLAYABLE_NOTES,
          judgedResultsRef.current
        )
      );

      setMissCount((value) => value + 1);
      setJudgedCount((value) => value + 1);

      setJudgments((current) => ({
        ...current,
        miss: current.miss + 1,
      }));

      setLastJudgment("MISS");
      spawnHitFeedback(zone, "miss", null);

      comboRef.current = 0;
      setCombo(0);
    },
    [PLAYABLE_NOTES, spawnHitFeedback]
  );

  // Finish a Hold note successfully.
  const completeHold = useCallback(
    (noteId: string, releaseOffset?: number) => {
      const hold = activeHoldsRef.current.get(noteId);

      if (!hold) return;

      activeHoldsRef.current.delete(noteId);
      judgedNotesRef.current.add(noteId);

      if (typeof releaseOffset === "number") {
        const releaseJudgment = calculateJudgment(releaseOffset);
        if (releaseJudgment === "miss") {
          registerMiss(noteId, hold.zone);
          return;
        }
        const finalJudgment =
          JUDGMENT_RANK[hold.judgment] <= JUDGMENT_RANK[releaseJudgment]
            ? hold.judgment
            : releaseJudgment;
        registerHit(noteId, hold.zone, finalJudgment, releaseOffset);
        return;
      }

      registerHit(noteId, hold.zone, hold.judgment, hold.offset);
    },
    [registerHit, registerMiss]
  );

  // Fail a Hold note.
  const failHold = useCallback(
    (noteId: string) => {
      const hold = activeHoldsRef.current.get(noteId);
      if (!hold) return;

      activeHoldsRef.current.delete(noteId);
      judgedNotesRef.current.add(noteId);

      registerMiss(noteId, hold.zone);
    },
    [registerMiss]
  );

  // Finish a Slide note successfully.
  const completeSlide = useCallback(
    (noteId: string, endOffset: number) => {
      const slide = activeSlidesRef.current.get(noteId);

      if (!slide) return;

      // Maimai DX slides have a generous end-arrival window.
      const effectiveEndOffset =
        Math.abs(endOffset) <= 100
          ? 0
          : Math.sign(endOffset) * (Math.abs(endOffset) - 80);

      const endJudgment = calculateJudgment(effectiveEndOffset);

      if (endJudgment === "miss") {
        activeSlidesRef.current.delete(noteId);
        judgedNotesRef.current.add(noteId);
        registerMiss(noteId, slide.endZone);
        return;
      }

      activeSlidesRef.current.delete(noteId);
      judgedNotesRef.current.add(noteId);

      // Use the worse judgment of the start and endpoint.
      const finalJudgment =
        JUDGMENT_RANK[slide.judgment] <=
        JUDGMENT_RANK[endJudgment]
          ? slide.judgment
          : endJudgment;

      registerHit(
        noteId,
        slide.endZone,
        finalJudgment,
        effectiveEndOffset
      );
      clock.playSlideSe();
      setLastJudgment(
        `SLIDE ${judgmentLabel(finalJudgment)}`
      );
    },
    [clock, registerHit, registerMiss]
  );

  // Fail a Slide note.
  const failSlide = useCallback(
    (noteId: string) => {
      const slide = activeSlidesRef.current.get(noteId);
      if (!slide) return;

      activeSlidesRef.current.delete(noteId);
      judgedNotesRef.current.add(noteId);

      registerMiss(noteId, slide.endZone);
    },
    [registerMiss]
  );

  // Handle Tap, Hold and Slide input.
  const recordHit = useCallback(
    (zone: ZoneId, source: string) => {
      if (statusRef.current !== "playing") return;

      const chartTime =
        clock.getTimeMs() - effectiveOffset;

      setLastInput(zone);

      // Slide endpoint input (works for both keyboard and direct tap on endZone).
      for (const [noteId, slide] of activeSlidesRef.current) {
        if (slide.endZone !== zone) continue;

        const note = SLIDE_NOTES.find(
          (item) => item.id === noteId
        );

        if (!note) continue;

        const endTime = note.time + note.duration;
        const endOffset = chartTime - endTime;

        if (
          endOffset >= -SLIDE_END_EARLY_WINDOW &&
          endOffset <= SLIDE_END_LATE_WINDOW
        ) {
          completeSlide(noteId, endOffset);
          return;
        }

        if (chartTime >= note.time) {
          slide.reachedEnd = true;
          slide.reachedAt = chartTime;
        }
      }

      const candidates = PLAYABLE_NOTES
        .filter(
          (note) =>
            matchesInputZone(note.zone, zone, note.type) &&
            !judgedNotesRef.current.has(note.id) &&
            !activeHoldsRef.current.has(note.id) &&
            !activeSlidesRef.current.has(note.id)
        )
        .map((note) => ({
          note,
          exact: note.zone === zone,
          offset: chartTime - note.time,
        }))
        .filter(
          (item) =>
            Math.abs(item.offset) <= JUDGMENT_WINDOW
        )
        .sort((a, b) => {
          if (a.exact !== b.exact) return a.exact ? -1 : 1;
          return Math.abs(a.offset) - Math.abs(b.offset);
        });

      const candidate = candidates[0];

      if (!candidate) return;

      const { note, offset } = candidate;
      const judgment = calculateJudgment(offset);

      if (judgment === "miss") return;

      // Tap: judge immediately.
      if (note.type === "tap") {
        clock.playTapSe(Boolean(note.isBreak));
        judgedNotesRef.current.add(note.id);
        registerHit(note.id, note.zone, judgment, offset);
        return;
      }

      // Touch: judge immediately with crystal/firework SE.
      if (note.type === "touch") {
        clock.playTouchSe(Boolean(note.isFirework));
        judgedNotesRef.current.add(note.id);
        registerHit(
          note.id,
          note.zone,
          judgment,
          offset,
          Boolean(note.isFirework)
        );
        return;
      }

      // Hold: start holding, remembering the actual inputZone used.
      if (note.type === "hold") {
        clock.playTapSe(Boolean(note.isBreak));
        activeHoldsRef.current.set(note.id, {
          noteId: note.id,
          zone: note.zone,
          inputZone: zone,
          judgment,
          offset,
        });

        setLastJudgment("HOLD START");
        return;
      }

      // Slide: register the start and track its input source.
      if (note.type === "slide" && note.endZone) {
        clock.playTapSe(Boolean(note.isBreak));
        clock.playSlideSe();
        const pointerMatch = source.match(/^pointer:(\d+)$/);

        // One star can launch several slides (simai "1-5[4:1]*-3[4:1]").
        const siblings = SLIDE_NOTES.filter(
          (item) =>
            item.zone === note.zone &&
            Math.abs(item.time - note.time) <= 2 &&
            item.endZone &&
            !judgedNotesRef.current.has(item.id) &&
            !activeSlidesRef.current.has(item.id)
        );

        for (const slideNote of siblings) {
          activeSlidesRef.current.set(slideNote.id, {
            noteId: slideNote.id,
            startZone: slideNote.zone,
            endZone: slideNote.endZone as ZoneId,
            judgment,
            source,
            pointerId: pointerMatch
              ? Number(pointerMatch[1])
              : null,
            reachedEnd: false,
            reachedAt: null,
          });
        }

        setLastJudgment("SLIDE START");
      }
    },
    [
      effectiveOffset,
      PLAYABLE_NOTES,
      SLIDE_NOTES,
      clock,
      completeSlide,
      registerHit,
    ]
  );

  // Pointer and keyboard input share this function.
  const pressZone = useCallback(
    (zone: ZoneId, source: string) => {
      const sources =
        pressedSourcesRef.current.get(zone) ??
        new Set<string>();

      if (sources.has(source)) return;

      sources.add(source);
      pressedSourcesRef.current.set(zone, sources);

      setActiveZones(
        Array.from(pressedSourcesRef.current.keys())
      );

      recordHit(zone, source);
    },
    [recordHit]
  );

  const releaseZone = useCallback(
    (zone: ZoneId, source: string) => {
      const sources = pressedSourcesRef.current.get(zone);

      if (!sources) return;

      sources.delete(source);

      if (sources.size === 0) {
        pressedSourcesRef.current.delete(zone);
      }

      setActiveZones(
        Array.from(pressedSourcesRef.current.keys())
      );

      // Another input source is still holding this zone.
      if (isZonePressed(zone)) return;

      const chartTime =
        clock.getTimeMs() - effectiveOffset;

      // Check Hold releases with maimai-style tail forgiveness.
      for (const [noteId, hold] of activeHoldsRef.current) {
        if (hold.inputZone !== zone && hold.zone !== zone) continue;
        if (isZonePressed(hold.inputZone) || isZonePressed(hold.zone)) {
          continue;
        }

        const note = HOLD_NOTES.find(
          (item) => item.id === noteId
        );

        if (!note) continue;

        const holdEnd = note.time + note.duration;

        if (chartTime >= holdEnd - HOLD_TAIL_FORGIVE_MS) {
          completeHold(noteId);
        } else {
          const heldMs = Math.max(0, chartTime - note.time);
          const heldRatio =
            note.duration > 0 ? heldMs / note.duration : 1;

          if (heldRatio >= 0.7) {
            completeHold(noteId, -75);
          } else if (heldRatio >= 0.45) {
            completeHold(noteId, -120);
          } else {
            failHold(noteId);
          }
        }
      }
    },
    [
      effectiveOffset,
      HOLD_NOTES,
      clock,
      completeHold,
      failHold,
      isZonePressed,
    ]
  );

  // Reset all gameplay data.
  const resetGameData = useCallback(() => {
    judgedNotesRef.current.clear();
    judgedResultsRef.current.clear();
    activeHoldsRef.current.clear();
    activeSlidesRef.current.clear();

    comboRef.current = 0;
    nextBeatRef.current = 0;

    setFrameTime(-effectiveOffset);

    setHitCount(0);
    setMissCount(0);
    setJudgedCount(0);

    setCombo(0);
    setMaxCombo(0);
    setAchievement(0);
    setFastCount(0);
    setLateCount(0);
    setHitEffects([]);
    setCenterFeedback(null);

    setJudgments({ ...INITIAL_JUDGMENTS });

    setLastJudgment("READY");
    setLastInput("NONE");
    setErrorMessage("");

    clearPressedSources();
    clock.reset();
  }, [effectiveOffset, clearPressedSources, clock]);

  // Start the actual audio clock.
  const beginPlayback = useCallback(async () => {
    try {
      clock.reset();
      await clock.start();

      setFrameTime(-effectiveOffset);
      setStatus("playing");
    } catch {
      setErrorMessage(
        "Audio could not start. Please check your browser audio permissions."
      );

      setStatus("idle");
    }
  }, [effectiveOffset, clock]);

  // Three-second countdown.
  const startCountdown = useCallback(() => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }

    resetGameData();

    countdownRemainingRef.current = 3;
    setCountdown(3);
    setStatus("countdown");

    countdownTimerRef.current = window.setInterval(() => {
      countdownRemainingRef.current -= 1;

      const remaining = countdownRemainingRef.current;
      setCountdown(remaining);

      if (remaining <= 0) {
        if (countdownTimerRef.current !== null) {
          window.clearInterval(countdownTimerRef.current);
          countdownTimerRef.current = null;
        }

        void beginPlayback();
      }
    }, 1000);
  }, [beginPlayback, resetGameData]);

  const pauseGame = useCallback(() => {
    if (statusRef.current !== "playing") return;

    clock.pause();
    clearPressedSources();

    setStatus("paused");
  }, [clock, clearPressedSources]);

  const resumeGame = useCallback(async () => {
    try {
      await clock.resume();
      setStatus("playing");
    } catch {
      setErrorMessage("Unable to resume audio.");
    }
  }, [clock]);

  // Keyboard input.
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      const zone = keyMap[key];

      if (!zone || event.repeat) return;

      event.preventDefault();
      pressZone(zone, `keyboard:${key}`);
    }

    function handleKeyUp(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      const zone = keyMap[key];

      if (zone) {
        releaseZone(zone, `keyboard:${key}`);
      }
    }

    function handleBlur() {
      clearPressedSources();
    }

    function handleContextMenu(event: MouseEvent) {
      if (
        statusRef.current === "playing" ||
        statusRef.current === "countdown"
      ) {
        event.preventDefault();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);
    window.addEventListener("contextmenu", handleContextMenu);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
      window.removeEventListener("contextmenu", handleContextMenu);
    };
  }, [keyMap, pressZone, releaseZone, clearPressedSources]);

  // Game loop.
  // AudioContext is the clock; RAF only updates visuals.
  useEffect(() => {
    if (status !== "playing") return;

    let animationId = 0;

    function frame() {
      const chartTime =
        clock.getTimeMs() - effectiveOffset;

      setFrameTime(chartTime);

      // Beat clicks (only when there is no backing track).
      if (
        !clock.hasAudio() &&
        chartTime >= 0 &&
        chartTime >= nextBeatRef.current * BEAT_MS
      ) {
        clock.playClick(
          nextBeatRef.current % 4 === 0 ? 1100 : 760
        );

        nextBeatRef.current =
          Math.floor(chartTime / BEAT_MS) + 1;
      }

      // Automatic Tap MISS.
      for (const note of TAP_NOTES) {
        if (
          !judgedNotesRef.current.has(note.id) &&
          chartTime > note.time + JUDGMENT_WINDOW
        ) {
          judgedNotesRef.current.add(note.id);
          registerMiss(note.id, note.zone);
        }
      }

      // Automatic Touch MISS.
      for (const note of TOUCH_NOTES) {
        if (
          !judgedNotesRef.current.has(note.id) &&
          chartTime > note.time + JUDGMENT_WINDOW
        ) {
          judgedNotesRef.current.add(note.id);
          registerMiss(note.id, note.zone);
        }
      }

      // Hold notes that were never started become MISS.
      for (const note of HOLD_NOTES) {
        if (
          !judgedNotesRef.current.has(note.id) &&
          !activeHoldsRef.current.has(note.id) &&
          chartTime > note.time + JUDGMENT_WINDOW
        ) {
          judgedNotesRef.current.add(note.id);
          registerMiss(note.id, note.zone);
        }
      }

      // Slide notes that were never started become MISS.
      for (const note of SLIDE_NOTES) {
        if (
          !judgedNotesRef.current.has(note.id) &&
          !activeSlidesRef.current.has(note.id) &&
          chartTime > note.time + JUDGMENT_WINDOW
        ) {
          judgedNotesRef.current.add(note.id);
          registerMiss(note.id, note.zone);
        }
      }

      // Check active Hold notes.
      for (const [noteId, hold] of activeHoldsRef.current) {
        const note = HOLD_NOTES.find(
          (item) => item.id === noteId
        );

        if (!note) continue;

        const holdEnd = note.time + note.duration;

        if (chartTime >= holdEnd) {
          if (
            isZonePressed(hold.inputZone) ||
            isZonePressed(hold.zone)
          ) {
            completeHold(noteId);
          } else {
            failHold(noteId);
          }
        }
      }

      // Check active Slide notes.
      for (const [noteId, slide] of activeSlidesRef.current) {
        const note = SLIDE_NOTES.find(
          (item) => item.id === noteId
        );

        if (!note) continue;

        const slideEnd = note.time + note.duration;
        const endOffset = chartTime - slideEnd;

        // If the gesture already reached the endpoint, complete it smoothly
        // as soon as it enters the arrival window (no longer requires keeping
        // the original finger held down).
        if (
          slide.reachedEnd &&
          endOffset >= -40 &&
          endOffset <= SLIDE_END_LATE_WINDOW
        ) {
          completeSlide(noteId, 0);
          continue;
        }

        if (endOffset > SLIDE_END_LATE_WINDOW) {
          failSlide(noteId);
        }
      }

      // Finish after every note has been judged.
      if (
        judgedNotesRef.current.size >= TOTAL_NOTES &&
        chartTime > LAST_NOTE_END + 1500
      ) {
        clock.pause();
        clearPressedSources();
        setStatus("finished");
        return;
      }

      animationId = window.requestAnimationFrame(frame);
    }

    animationId = window.requestAnimationFrame(frame);

    return () => {
      window.cancelAnimationFrame(animationId);
    };
  }, [
    effectiveOffset,
    BEAT_MS,
    HOLD_NOTES,
    LAST_NOTE_END,
    SLIDE_NOTES,
    TAP_NOTES,
    TOUCH_NOTES,
    TOTAL_NOTES,
    status,
    clock,
    registerMiss,
    completeHold,
    failHold,
    completeSlide,
    failSlide,
    isZonePressed,
    clearPressedSources,
  ]);

  // Clean up timers and audio when unmounted.
  useEffect(() => {
    return () => {
      if (countdownTimerRef.current !== null) {
        window.clearInterval(countdownTimerRef.current);
      }

      void clock.dispose();
    };
  }, [clock]);

  // Pointer input (supports both HTML buttons and SVG bezel arc segments).
  const handlePointerDown = (
    event: PointerEvent<Element>,
    zone: ZoneId
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if ("setPointerCapture" in event.currentTarget) {
      event.currentTarget.setPointerCapture(event.pointerId);
    }

    pressZone(zone, `pointer:${event.pointerId}`);
  };

  const handlePointerUp = (
    event: PointerEvent<Element>,
    zone: ZoneId
  ) => {
    event.preventDefault();
    event.stopPropagation();

    releaseZone(zone, `pointer:${event.pointerId}`);
  };

  // Check if a pointer at arena percentage coordinates hits any Touch note
  // or completes an active Slide endpoint.
  const triggerTouchAtPoint = (point: { x: number; y: number }) => {
    if (statusRef.current !== "playing") return;

    const chartTime = clock.getTimeMs() - effectiveOffset;

    for (const note of TOUCH_NOTES) {
      if (judgedNotesRef.current.has(note.id)) continue;

      const offset = chartTime - note.time;
      if (Math.abs(offset) > JUDGMENT_WINDOW) continue;

      if (!isPointNearZone(point, note.zone, 18)) continue;

      const judgment = calculateJudgment(offset);
      if (judgment === "miss") continue;

      clock.playTouchSe(Boolean(note.isFirework));
      judgedNotesRef.current.add(note.id);
      setLastInput(note.zone);
      registerHit(
        note.id,
        note.zone,
        judgment,
        offset,
        Boolean(note.isFirework)
      );
    }

    // Any finger wiping over an active Slide's endpoint completes it.
    for (const [noteId, slide] of activeSlidesRef.current) {
      if (!isPointNearZone(point, slide.endZone, 19)) continue;

      const note = SLIDE_NOTES.find((item) => item.id === noteId);
      if (!note) continue;

      const slideEnd = note.time + note.duration;
      const endOffset = chartTime - slideEnd;

      slide.reachedEnd = true;
      slide.reachedAt = chartTime;

      if (
        endOffset >= -SLIDE_END_EARLY_WINDOW &&
        endOffset <= SLIDE_END_LATE_WINDOW
      ) {
        completeSlide(noteId, endOffset);
      }
    }
  };

  // Allow direct tapping on any Touch zone (A/B/C/D/E) anywhere on the arena.
  const handleArenaPointerDown = (
    event: PointerEvent<HTMLDivElement>
  ) => {
    if (statusRef.current !== "playing") return;

    event.preventDefault();

    const rect = arenaRef.current?.getBoundingClientRect();
    if (!rect || rect.width <= 0 || rect.height <= 0) return;

    triggerTouchAtPoint({
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    });
  };

  // Track pointer movement across the entire arena.
  const handleArenaPointerMove = (
    event: PointerEvent<HTMLDivElement>
  ) => {
    if (statusRef.current !== "playing") return;

    const rect = arenaRef.current?.getBoundingClientRect();

    if (!rect || rect.width <= 0 || rect.height <= 0) {
      return;
    }

    const point = {
      x: ((event.clientX - rect.left) / rect.width) * 100,
      y: ((event.clientY - rect.top) / rect.height) * 100,
    };

    if (event.buttons > 0 || event.pointerType === "touch") {
      triggerTouchAtPoint(point);
    }
  };

  const achievementText = achievement.toFixed(4);
  const rank = getMaimaiRank(achievement);

  // Notes currently visible on the radial track.
  const displayNotes = PLAYABLE_NOTES.filter((note) => {
    if (judgedNotesRef.current.has(note.id)) return false;

    const noteApproach =
      note.type === "touch" ? touchApproachTime : approachTime;

    const visibleEnd =
      note.type === "hold" || note.type === "slide"
        ? note.time + note.duration
        : note.time;

    return (
      frameTime >= note.time - noteApproach &&
      frameTime <= visibleEnd + JUDGMENT_WINDOW
    );
  });

  const statusLabel: Record<GameStatus, string> = {
    idle: "READY",
    countdown: "COUNTDOWN",
    playing: "PLAYING",
    paused: "PAUSED",
    finished: "FINISHED",
  };

  return (
    <section
      onContextMenu={(event) => event.preventDefault()}
      className="grid select-none gap-6 lg:grid-cols-[minmax(0,1fr)_280px]"
    >
      {/* Game field */}
      <div
        ref={fieldRef}
        onContextMenu={(event) => event.preventDefault()}
        style={{ WebkitTouchCallout: "none" }}
        className={`relative flex touch-none select-none flex-col items-center overflow-hidden border border-white/10 bg-[#050A14] ${
          isFullscreen
            ? "h-screen w-screen justify-end gap-3 rounded-none px-4 pb-5 pt-[20vh]"
            : "min-h-[600px] justify-center rounded-3xl p-4 md:min-h-[760px] md:p-6"
        }`}
      >
        {coverUrl && (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={coverUrl}
            alt=""
            aria-hidden="true"
            style={{ opacity: Math.max(0.05, 1 - settings.bgDim) }}
            className="pointer-events-none absolute inset-0 h-full w-full object-cover blur-[2px] transition-opacity"
          />
        )}
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(56,189,248,0.12),transparent_60%)]" />

        {/* Fullscreen top cabinet score screen (directly above the chart playfield) */}
        {isFullscreen ? (
          <div className="relative z-50 flex w-full max-w-[1440px] flex-wrap items-center justify-between gap-4 rounded-2xl border border-cyan-400/35 bg-[#07111F]/92 px-6 py-4 shadow-[0_0_32px_rgba(0,0,0,0.7)] backdrop-blur-md">
            <div className="min-w-[200px]">
              <p className="truncate text-base font-black tracking-wide text-white md:text-lg">
                {ACTIVE_CHART.title}
              </p>
              <p className="truncate text-xs font-semibold text-cyan-300/80">
                {subtitle || ACTIVE_CHART.artist}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-6">
              <div className="flex items-baseline gap-3">
                <span className="text-3xl font-black tabular-nums text-amber-300 md:text-4xl">
                  {achievementText}%
                </span>
                <span
                  className={`rounded-lg border px-2.5 py-1 text-base font-black md:text-lg ${rankBadgeStyle(
                    rank
                  )}`}
                >
                  {rank}
                </span>
              </div>

              <div className="hidden items-center gap-4 border-l border-white/15 pl-5 text-sm sm:flex">
                <div className="text-center">
                  <p className="text-[11px] font-bold text-slate-400">COMBO</p>
                  <p className="text-base font-black tabular-nums text-white">
                    {combo}
                    <span className="text-xs font-normal text-slate-400">
                      /{maxCombo}
                    </span>
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-[11px] font-bold text-amber-300">C-PERF</p>
                  <p className="text-base font-bold tabular-nums text-white">
                    {judgments["critical-perfect"]}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-[11px] font-bold text-orange-300">PERF</p>
                  <p className="text-base font-bold tabular-nums text-white">
                    {judgments.perfect}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-[11px] font-bold text-pink-300">GREAT</p>
                  <p className="text-base font-bold tabular-nums text-white">
                    {judgments.great}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-[11px] font-bold text-emerald-300">GOOD</p>
                  <p className="text-base font-bold tabular-nums text-white">
                    {judgments.good}
                  </p>
                </div>
                <div className="text-center">
                  <p className="text-[11px] font-bold text-slate-400">MISS</p>
                  <p className="text-base font-bold tabular-nums text-white">
                    {judgments.miss}
                  </p>
                </div>
                <div className="border-l border-white/15 pl-4 text-xs font-bold">
                  <span className="text-sky-300">F {fastCount}</span>
                  <span className="mx-1.5 text-slate-600">/</span>
                  <span className="text-rose-300">L {lateCount}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              {status === "idle" && (
                <button
                  type="button"
                  onClick={startCountdown}
                  className="rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-black text-[#07111F] transition hover:bg-cyan-300"
                >
                  START
                </button>
              )}
              {status === "playing" && (
                <button
                  type="button"
                  onClick={pauseGame}
                  className="rounded-xl border border-yellow-400/50 bg-yellow-400/15 px-4 py-2.5 text-sm font-bold text-yellow-300 transition hover:bg-yellow-400/25"
                >
                  PAUSE
                </button>
              )}
              {status === "paused" && (
                <button
                  type="button"
                  onClick={() => void resumeGame()}
                  className="rounded-xl bg-cyan-400 px-5 py-2.5 text-sm font-black text-[#07111F] transition hover:bg-cyan-300"
                >
                  RESUME
                </button>
              )}
              {(status === "paused" || status === "finished") && (
                <button
                  type="button"
                  onClick={startCountdown}
                  className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-sm font-bold text-white transition hover:bg-white/20"
                >
                  RESTART
                </button>
              )}
              <button
                type="button"
                onClick={() => void toggleFullscreen()}
                className="rounded-xl border border-cyan-400/40 bg-cyan-400/15 px-4 py-2.5 text-sm font-bold text-cyan-200 transition hover:bg-cyan-400/25"
              >
                退出全屏
              </button>
            </div>
          </div>
        ) : (
          <div className="absolute right-4 top-4 z-50">
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              className="rounded-xl border border-cyan-400/40 bg-[#07111F]/80 px-3.5 py-2 text-xs font-bold text-cyan-200 backdrop-blur-md transition hover:bg-cyan-400/20"
            >
              白板全屏
            </button>
          </div>
        )}

        <div
          ref={arenaRef}
          onContextMenu={(event) => event.preventDefault()}
          onPointerDown={handleArenaPointerDown}
          onPointerMove={handleArenaPointerMove}
          style={{ WebkitTouchCallout: "none" }}
          className={`relative aspect-square touch-none select-none ${
            isFullscreen
              ? "h-[min(62vh,88vw)] w-[min(62vh,88vw)]"
              : "w-full max-w-[740px]"
          }`}
        >
          {/* AstroDX / maimai DX circular screen & crisp judgment ring */}
          <div className="pointer-events-none absolute inset-[11%] rounded-full border-[2.5px] border-white/75 bg-[#040914]/85 shadow-[0_0_48px_rgba(56,189,248,0.16),inset_0_0_40px_rgba(0,0,0,0.75)]" />
          <div className="pointer-events-none absolute inset-[29%] rounded-full border border-white/10" />

          {/* 8 curved arcade bezel buttons around the outside of the judgment ring */}
          <svg
            viewBox="0 0 100 100"
            className="absolute inset-0 z-20 h-full w-full overflow-visible"
          >
            {OUTER_BEZEL_SECTORS.map((sector) => {
              const active = activeZones.includes(sector.id);
              const keyText = keyLabels[sector.id];

              return (
                <g
                  key={sector.id}
                  role="button"
                  aria-label={`${sector.id} button`}
                  onPointerDown={(event) =>
                    handlePointerDown(event, sector.id)
                  }
                  onPointerUp={(event) =>
                    handlePointerUp(event, sector.id)
                  }
                  onPointerCancel={(event) =>
                    handlePointerUp(event, sector.id)
                  }
                  className="cursor-pointer touch-none"
                >
                  <path
                    d={sector.path}
                    fill={
                      active
                        ? "rgba(34, 211, 238, 0.85)"
                        : "rgba(30, 38, 54, 0.88)"
                    }
                    stroke={
                      active
                        ? "rgba(255, 255, 255, 0.95)"
                        : "rgba(148, 163, 184, 0.35)"
                    }
                    strokeWidth={active ? "0.7" : "0.45"}
                    className="transition-colors duration-75"
                  />
                  {/* Sensor dot directly on the judgment ring (AstroDX preview style) */}
                  <circle
                    cx={sector.dotX}
                    cy={sector.dotY}
                    r={active ? "1.6" : "1.15"}
                    fill={active ? "#ffffff" : "#e2e8f0"}
                    className="pointer-events-none"
                  />
                  {/* Button number & key label on the outer bezel */}
                  <text
                    x={sector.labelX}
                    y={sector.labelY - 0.6}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={active ? "#07111F" : "#e2e8f0"}
                    fontSize="3.4"
                    fontWeight="900"
                    className="pointer-events-none select-none"
                  >
                    {sector.num}
                  </text>
                  <text
                    x={sector.labelX}
                    y={sector.labelY + 2.6}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fill={active ? "#07111F" : "rgba(148,163,184,0.85)"}
                    fontSize="2.1"
                    fontWeight="700"
                    className="pointer-events-none select-none"
                  >
                    {keyText}
                  </text>
                </g>
              );
            })}
          </svg>

          {/* Moving Tap, Hold, Slide and inward-closing Touch notes */}
          {displayNotes.map((note) => {
            const targetPoint = SLIDE_ZONES[note.zone];
            const targetX = targetPoint?.x ?? 50;
            const targetY = targetPoint?.y ?? 50;

            const isEach = EACH_NOTE_IDS.has(note.id);
            const isBreak = Boolean(note.isBreak);

            if (note.type === "touch") {
              const touchProgress = Math.max(
                0,
                Math.min(
                  1,
                  (frameTime - (note.time - touchApproachTime)) /
                    touchApproachTime
                )
              );

              // Four triangular petals shrink inward from outer gap to center.
              const petalGap = (1 - touchProgress) * 26;
              const petalColor = isEach ? "#fbbf24" : "#38bdf8";

              return (
                <div
                  key={note.id}
                  className="pointer-events-none absolute z-30 h-[17.5%] w-[17.5%] -translate-x-1/2 -translate-y-1/2"
                  style={{
                    left: `${targetX}%`,
                    top: `${targetY}%`,
                    opacity: 0.35 + touchProgress * 0.65,
                  }}
                >
                  {note.isFirework && (
                    <span className="absolute inset-[-14%] animate-pulse rounded-full border-2 border-dashed border-amber-300/70 shadow-[0_0_24px_rgba(251,191,36,0.55)]" />
                  )}
                  <svg
                    viewBox="0 0 100 100"
                    className={`h-full w-full ${
                      isEach
                        ? "drop-shadow-[0_0_12px_rgba(251,191,36,0.9)]"
                        : "drop-shadow-[0_0_12px_rgba(56,189,248,0.9)]"
                    }`}
                  >
                    {/* Center target dot */}
                    <circle
                      cx="50"
                      cy="50"
                      r="7"
                      fill="#ffffff"
                      opacity="0.9"
                    />
                    {/* Top petal */}
                    <polygon
                      points={`50,${42 - petalGap} 38,${22 - petalGap} 62,${22 - petalGap}`}
                      fill={petalColor}
                      stroke="#ffffff"
                      strokeWidth="3"
                      strokeLinejoin="round"
                    />
                    {/* Right petal */}
                    <polygon
                      points={`${58 + petalGap},50 ${78 + petalGap},38 ${78 + petalGap},62`}
                      fill={petalColor}
                      stroke="#ffffff"
                      strokeWidth="3"
                      strokeLinejoin="round"
                    />
                    {/* Bottom petal */}
                    <polygon
                      points={`50,${58 + petalGap} 38,${78 + petalGap} 62,${78 + petalGap}`}
                      fill={petalColor}
                      stroke="#ffffff"
                      strokeWidth="3"
                      strokeLinejoin="round"
                    />
                    {/* Left petal */}
                    <polygon
                      points={`${42 - petalGap},50 ${22 - petalGap},38 ${22 - petalGap},62`}
                      fill={petalColor}
                      stroke="#ffffff"
                      strokeWidth="3"
                      strokeLinejoin="round"
                    />
                  </svg>
                </div>
              );
            }

            const dx = targetX - 50;
            const dy = targetY - 50;
            const targetDistance = Math.hypot(dx, dy);

            const isHold = note.type === "hold";
            const isSlide = note.type === "slide";

            const isHolding =
              activeHoldsRef.current.has(note.id);

            const activeSlide =
              activeSlidesRef.current.get(note.id);

            const isSliding = Boolean(activeSlide);

            // Tap movement progress.
            const tapProgress = Math.max(
              0,
              Math.min(
                1,
                (frameTime - (note.time - approachTime)) /
                  approachTime
              )
            );

            // Hold and Slide start progress.
            const startProgress = Math.max(
              0,
              Math.min(
                1,
                (frameTime - (note.time - approachTime)) /
                  approachTime
              )
            );

            // Hold end progress.
            const holdEndTime = note.time + note.duration;

            const endProgress = Math.max(
              0,
              Math.min(
                1,
                (frameTime - (holdEndTime - approachTime)) /
                  approachTime
              )
            );

            const startRadius =
              0.15 + startProgress * 0.85;

            const endRadius =
              0.15 + endProgress * 0.85;

            // The Hold bar shrinks as its end approaches the outer ring.
            const holdLength = Math.max(
              0,
              (startRadius - endRadius) * targetDistance
            );

            const holdX = 50 + dx * endRadius;
            const holdY = 50 + dy * endRadius;

            const holdAngle =
              Math.atan2(dy, dx) * (180 / Math.PI);

            // Tap and Hold heads move from the center outward.
            const tapRadius =
              0.15 + tapProgress * 0.85;

            const tapX = 50 + dx * tapRadius;
            const tapY = 50 + dy * tapRadius;

            let x = isHold
              ? 50 + dx * startRadius
              : tapX;

            let y = isHold
              ? 50 + dy * startRadius
              : tapY;

            // Slide path and moving head (1-beat wait after Star Tap).
            const slideEndZone = note.endZone;
            const slidePath = isSlide && slideEndZone
              ? getSlidePath(
                  note.zone,
                  slideEndZone,
                  note.slideShape ?? "straight",
                  note.slideSegments
                )
              : null;

            const slideDelay =
              note.slideDelay ??
              Math.min(BEAT_MS, note.duration * 0.5);
            const slideMoveStart = note.time + slideDelay;
            const slideMoveDuration = Math.max(
              1,
              note.duration - slideDelay
            );

            const slideProgress = slidePath
              ? getSlideProgress(
                  frameTime,
                  slideMoveStart,
                  slideMoveDuration,
                  slidePath
                )
              : null;

            if (isSlide && slidePath && slideProgress) {
              if (frameTime < note.time) {
                x = 50 + dx * startRadius;
                y = 50 + dy * startRadius;
              } else if (frameTime < slideMoveStart) {
                x = slidePath.start.x;
                y = slidePath.start.y;
              } else {
                x = slideProgress.x;
                y = slideProgress.y;
              }
            }

            const slideLength = slidePath ? slidePath.length : 0;

            const slideHeadActive =
              isSliding ||
              (isSlide && frameTime >= note.time);

            const slideLabel =
              note.endZone
                ? `${note.zone} → ${note.endZone}`
                : "SLIDE";

            const noteApproachScale =
              0.48 + startProgress * 0.52;

            const tapRingStyle = isBreak
              ? "border-[4px] border-orange-400 bg-red-500/30 shadow-[0_0_28px_rgba(249,115,22,0.95)]"
              : isEach
                ? "border-[4px] border-amber-300 bg-amber-400/25 shadow-[0_0_24px_rgba(251,191,36,0.9)]"
                : "border-[4px] border-pink-400 bg-pink-500/25 shadow-[0_0_24px_rgba(244,114,182,0.85)]";

            const holdBarStyle = isBreak
              ? isHolding
                ? "border-orange-200 bg-orange-400/75 shadow-[0_0_24px_rgba(249,115,22,0.95)]"
                : "border-orange-300/80 bg-red-500/40 shadow-[0_0_16px_rgba(249,115,22,0.65)]"
              : isEach
                ? isHolding
                  ? "border-amber-100 bg-amber-300/75 shadow-[0_0_24px_rgba(251,191,36,0.95)]"
                  : "border-amber-200/80 bg-amber-400/40 shadow-[0_0_16px_rgba(251,191,36,0.6)]"
                : isHolding
                  ? "border-pink-100 bg-pink-400/75 shadow-[0_0_24px_rgba(244,114,182,0.95)]"
                  : "border-pink-200/80 bg-pink-500/40 shadow-[0_0_16px_rgba(244,114,182,0.6)]";

            const chevronCount = Math.max(
              5,
              Math.floor(slideLength / 8)
            );
            const slideChevrons = slidePath
              ? getSlideSamplePoints(slidePath, chevronCount)
              : [];

            return (
              <Fragment key={note.id}>
                {/* Hold duration bar */}
                {isHold && holdLength > 0 && (
                  <div
                    className={`pointer-events-none absolute z-10 rounded-full border-2 ${holdBarStyle}`}
                    style={{
                      left: `${holdX}%`,
                      top: `${holdY}%`,
                      width: `${holdLength}%`,
                      height: isHolding ? "5.4%" : "4.6%",
                      minHeight: "12px",
                      transform: `translateY(-50%) rotate(${holdAngle}deg)`,
                      transformOrigin: "0% 50%",
                    }}
                  />
                )}

                {/* Slide trajectory with maimai-style chevrons (supports straight & arc) */}
                {isSlide && slidePath && (
                  <>
                    {slideChevrons.map((pt, idx) => (
                      <span
                        key={idx}
                        className={`pointer-events-none absolute z-10 text-sm font-black leading-none ${
                          slideHeadActive
                            ? isEach
                              ? "text-amber-300 drop-shadow-[0_0_8px_rgba(251,191,36,0.9)]"
                              : "text-sky-300 drop-shadow-[0_0_8px_rgba(56,189,248,0.9)]"
                            : "text-sky-300/45"
                        }`}
                        style={{
                          left: `${pt.x}%`,
                          top: `${pt.y}%`,
                          transform: `translate(-50%, -50%) rotate(${pt.angleDeg}deg)`,
                        }}
                      >
                        &gt;
                      </span>
                    ))}

                    {/* Slide endpoint */}
                    <div
                      className={`pointer-events-none absolute z-20 flex h-[11.5%] w-[11.5%] items-center justify-center rounded-full border-[3px] text-xs font-black ${
                        isEach
                          ? "border-amber-300 bg-amber-500/20 text-amber-100 shadow-[0_0_22px_rgba(251,191,36,0.7)]"
                          : "border-sky-300 bg-sky-500/20 text-sky-100 shadow-[0_0_22px_rgba(56,189,248,0.7)]"
                      }`}
                      style={{
                        left: `${slidePath.end.x}%`,
                        top: `${slidePath.end.y}%`,
                        transform: "translate(-50%, -50%)",
                      }}
                    >
                      {note.endZone}
                    </div>

                    {/* Slide route label */}
                    {isSliding && (
                      <div
                        className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 rounded-md bg-sky-950/90 px-2 py-1 text-[9px] font-black text-sky-200"
                        style={{
                          left: `${slidePath.end.x}%`,
                          top: `${slidePath.end.y - 8}%`,
                        }}
                      >
                        {slideLabel}
                      </div>
                    )}
                  </>
                )}

                {/* Note head */}
                {isSlide ? (
                  <div
                    className={`pointer-events-none absolute z-30 flex h-[11.5%] w-[11.5%] items-center justify-center ${
                      isSliding ? "scale-110" : ""
                    }`}
                    style={{
                      left: `${x}%`,
                      top: `${y}%`,
                      transform: `translate(-50%, -50%) scale(${
                        frameTime < note.time ? noteApproachScale : 1
                      }) rotate(${frameTime * 0.22}deg)`,
                    }}
                  >
                    <svg
                      viewBox="0 0 100 100"
                      className={`h-full w-full ${
                        isEach
                          ? "drop-shadow-[0_0_12px_rgba(251,191,36,0.95)]"
                          : "drop-shadow-[0_0_12px_rgba(56,189,248,0.95)]"
                      }`}
                    >
                      <polygon
                        points="50,6 63,35 95,38 70,59 78,91 50,74 22,91 30,59 5,38 37,35"
                        fill={isEach ? "#fbbf24" : "#38bdf8"}
                        stroke="#ffffff"
                        strokeWidth="6"
                        strokeLinejoin="round"
                      />
                    </svg>
                  </div>
                ) : (
                  <div
                    className={`pointer-events-none absolute z-30 flex items-center justify-center rounded-full ${
                      isHold
                        ? `h-[11%] w-[11%] border-[4px] ${
                            isBreak
                              ? "border-orange-300 bg-red-500/80 shadow-[0_0_25px_rgba(249,115,22,0.9)]"
                              : isEach
                                ? "border-amber-200 bg-amber-400/80 shadow-[0_0_25px_rgba(251,191,36,0.85)]"
                                : "border-pink-200 bg-pink-500/80 shadow-[0_0_25px_rgba(244,114,182,0.85)]"
                          }`
                        : `h-[10.5%] w-[10.5%] ${tapRingStyle}`
                    } ${
                      isHolding ? "scale-110 ring-4 ring-white/50" : ""
                    }`}
                    style={{
                      left: `${x}%`,
                      top: `${y}%`,
                      transform: `translate(-50%, -50%) scale(${noteApproachScale})`,
                    }}
                  >
                    <span className="h-[42%] w-[42%] rounded-full border-2 border-white/90 bg-white/25" />
                  </div>
                )}
              </Fragment>
            );
          })}

          {/* Hit burst VFX & floating zone judgment */}
          {hitEffects.map((effect) => {
            const point = SLIDE_ZONES[effect.zone];
            const isMiss = effect.judgment === "miss";

            return (
              <div
                key={effect.id}
                className="pointer-events-none absolute z-35 flex -translate-x-1/2 -translate-y-1/2 flex-col items-center justify-center"
                style={{
                  left: `${point.x}%`,
                  top: `${point.y}%`,
                }}
              >
                <span
                  className={`h-20 w-20 animate-ping rounded-full border-2 opacity-60 ${
                    isMiss
                      ? "border-slate-500/60"
                      : effect.isFirework
                        ? "border-amber-300 shadow-[0_0_32px_rgba(251,191,36,0.9)]"
                        : effect.judgment === "critical-perfect"
                          ? "border-amber-300"
                          : "border-pink-400"
                  }`}
                />
                {effect.isFirework && !isMiss && (
                  <span className="absolute h-36 w-36 animate-ping rounded-full border-2 border-dashed border-cyan-300/80 opacity-75" />
                )}
                <span
                  className={`-mt-12 whitespace-nowrap text-[10px] font-black tracking-wider ${judgmentColorClass(
                    effect.judgment
                  )}`}
                >
                  {effect.judgment === "critical-perfect"
                    ? "CRITICAL"
                    : effect.judgment.toUpperCase()}
                  {effect.bias ? ` · ${effect.bias.toUpperCase()}` : ""}
                </span>
              </div>
            );
          })}

          {/* Center C / Clean translucent Combo & Judgment HUD (AstroDX style) */}
          <div className="absolute left-1/2 top-1/2 z-20 flex h-[24%] w-[24%] -translate-x-1/2 -translate-y-1/2 items-center justify-center">
            <button
              type="button"
              aria-label="Center C zone"
              onPointerDown={(event) =>
                handlePointerDown(event, "C")
              }
              onPointerUp={(event) =>
                handlePointerUp(event, "C")
              }
              onPointerCancel={(event) =>
                handlePointerUp(event, "C")
              }
              className={`flex h-full w-full touch-none flex-col items-center justify-center rounded-full border transition-all duration-75 ${
                activeZones.includes("C")
                  ? "scale-95 border-cyan-200 bg-cyan-300/35 text-white shadow-[0_0_35px_rgba(34,211,238,0.75)]"
                  : status === "playing"
                    ? "border-white/15 bg-transparent text-white/90"
                    : "border-cyan-400/35 bg-[#0A1628]/70 text-cyan-200"
              }`}
            >
              {status === "playing" ? (
                <>
                  {combo > 0 && (
                    <>
                      <span className="text-[9px] font-bold tracking-[0.22em] text-cyan-300/80">
                        COMBO
                      </span>
                      <span className="text-3xl font-black leading-none text-white tabular-nums drop-shadow-[0_2px_10px_rgba(0,0,0,0.85)] md:text-5xl">
                        {combo}
                      </span>
                    </>
                  )}
                  {centerFeedback && (
                    <span
                      key={centerFeedback.seq}
                      className={`mt-1 text-[10px] font-black tracking-wider md:text-xs ${judgmentColorClass(
                        centerFeedback.judgment
                      )}`}
                    >
                      {centerFeedback.judgment === "critical-perfect"
                        ? "CRITICAL"
                        : centerFeedback.judgment.toUpperCase()}
                      {centerFeedback.bias
                        ? ` ${centerFeedback.bias.toUpperCase()}`
                        : ""}
                    </span>
                  )}
                </>
              ) : (
                <>
                  <span className="text-2xl font-black md:text-4xl">
                    C
                  </span>

                  <span className="mt-1 text-[9px] font-bold tracking-widest opacity-70 md:text-xs">
                    {keyLabels.C}
                  </span>
                </>
              )}
            </button>
          </div>

          {/* Countdown / game overlay */}
          {(status === "idle" ||
            status === "countdown" ||
            status === "paused" ||
            status === "finished") && (
            <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center">
              <div className="rounded-3xl border border-cyan-400/30 bg-[#07111F]/90 px-8 py-6 text-center shadow-2xl backdrop-blur-md">
                <p className="text-xs font-bold tracking-[0.3em] text-cyan-300">
                  {statusLabel[status]}
                </p>

                {status === "countdown" ? (
                  <p className="mt-2 text-7xl font-black text-white">
                    {countdown}
                  </p>
                ) : (
                  <p className="mt-3 text-2xl font-black text-white">
                    {status === "idle"
                      ? ACTIVE_CHART.title
                      : status === "paused"
                        ? "GAME PAUSED"
                        : "TRACK CLEAR"}
                  </p>
                )}

                <p className="mt-2 text-xs text-slate-400">
                  {status === "idle"
                    ? subtitle || ACTIVE_CHART.artist || "Press START GAME to begin"
                    : status === "countdown"
                      ? "GET READY!"
                      : status === "paused"
                        ? "Resume when ready"
                        : "YOUR RESULT IS READY"}
                </p>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Game control and statistics */}
      <aside className="flex flex-col gap-4">
        {/* Game control */}
        <div className="rounded-2xl border border-white/10 bg-[#0B1929] p-5">
          <p className="text-xs font-bold tracking-widest text-cyan-300">
            GAME CONTROL
          </p>

          <div className="mt-3 flex items-center gap-3">
            <span
              className={`h-2.5 w-2.5 rounded-full ${
                status === "playing"
                  ? "animate-pulse bg-green-400"
                  : "bg-slate-500"
              }`}
            />

            <span className="text-sm font-bold text-white">
              {statusLabel[status]}
            </span>
          </div>

          {status === "idle" && (
            <button
              type="button"
              onClick={startCountdown}
              className="mt-5 w-full rounded-xl bg-cyan-400 px-5 py-4 text-sm font-black tracking-wider text-[#07111F] transition hover:bg-cyan-300"
            >
              START GAME
            </button>
          )}

          {status === "playing" && (
            <button
              type="button"
              onClick={pauseGame}
              className="mt-5 w-full rounded-xl border border-yellow-400/40 bg-yellow-400/10 px-5 py-3 text-sm font-bold text-yellow-300 transition hover:bg-yellow-400/20"
            >
              PAUSE
            </button>
          )}

          {status === "paused" && (
            <button
              type="button"
              onClick={() => void resumeGame()}
              className="mt-5 w-full rounded-xl bg-cyan-400 px-5 py-3 text-sm font-black text-[#07111F] transition hover:bg-cyan-300"
            >
              RESUME
            </button>
          )}

          {(status === "finished" || status === "paused") && (
            <button
              type="button"
              onClick={startCountdown}
              className="mt-3 w-full rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-bold text-slate-200 transition hover:bg-white/10"
            >
              RESTART
            </button>
          )}

          {errorMessage && (
            <p className="mt-3 text-xs leading-5 text-red-400">
              {errorMessage}
            </p>
          )}
        </div>

        {/* Score */}
        <div className="rounded-2xl border border-white/10 bg-[#0B1929] p-5">
          <p className="text-xs font-bold tracking-widest text-slate-500">
            SCORE
          </p>

          <div className="mt-4 grid grid-cols-2 gap-4">
            <div>
              <p className="text-xs text-slate-500">ACHIEVEMENT</p>

              <p className="mt-1 text-2xl font-black tabular-nums text-amber-300">
                {achievementText}%
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">RANK</p>

              <div className="mt-1">
                <span
                  className={`inline-flex rounded-lg border px-2.5 py-0.5 text-lg font-black tracking-wider ${rankBadgeStyle(
                    rank
                  )}`}
                >
                  {rank}
                </span>
              </div>
            </div>

            <div>
              <p className="text-xs text-slate-500">COMBO</p>

              <p className="mt-1 text-2xl font-black text-white">
                {combo}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">MAX COMBO</p>

              <p className="mt-1 text-2xl font-black text-white">
                {maxCombo}
              </p>
            </div>
          </div>

          <div className="mt-3 flex items-center justify-between text-xs text-slate-400">
            <span>PROGRESS</span>
            <span className="font-bold tabular-nums text-white">
              {judgedCount}/{TOTAL_NOTES}
            </span>
          </div>

          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-cyan-400 transition-all"
              style={{
                width: `${
                  TOTAL_NOTES > 0 ? (judgedCount / TOTAL_NOTES) * 100 : 0
                }%`,
              }}
            />
          </div>

          <div className="mt-4 flex flex-wrap justify-between gap-2 text-xs text-slate-500">
            <span>TAP: {TAP_NOTES.length}</span>
            <span>HOLD: {HOLD_NOTES.length}</span>
            <span>SLIDE: {SLIDE_NOTES.length}</span>
            <span>TOUCH: {TOUCH_NOTES.length}</span>
          </div>
        </div>

        {/* Judgment statistics */}
        <div className="rounded-2xl border border-white/10 bg-[#0B1929] p-5">
          <p className="text-xs font-bold tracking-widest text-slate-500">
            JUDGMENT
          </p>

          <div className="mt-3 space-y-2">
            {(
              [
                "critical-perfect",
                "perfect",
                "great",
                "good",
                "miss",
              ] as Judgment[]
            ).map((item) => (
              <div
                key={item}
                className="flex items-center justify-between text-xs"
              >
                <span className="text-slate-400">
                  {judgmentLabel(item)}
                </span>

                <span className="font-bold tabular-nums text-white">
                  {judgments[item]}
                </span>
              </div>
            ))}
          </div>

          <div className="mt-3 flex items-center justify-between border-t border-white/10 pt-2.5 text-xs">
            <span className="font-bold text-sky-300">
              FAST: <span className="tabular-nums">{fastCount}</span>
            </span>
            <span className="font-bold text-rose-300">
              LATE: <span className="tabular-nums">{lateCount}</span>
            </span>
          </div>
        </div>

        {/* Last judgment */}
        <div className="rounded-2xl border border-cyan-400/20 bg-cyan-400/5 p-5">
          <p className="text-xs font-bold tracking-widest text-cyan-300">
            LAST JUDGMENT
          </p>

          <p className="mt-3 text-lg font-black text-white">
            {lastJudgment}
          </p>

          <p className="mt-3 text-xs text-slate-500">
            LAST INPUT: {lastInput}
          </p>

          <p className="mt-3 text-xs leading-5 text-slate-500">
            {settings.keyPreset === "ring"
              ? "E D C X Z A Q W = A1-A8（顺时针环形）"
              : "Q W E R / U I O P = A1-A8"}
            <br />
            {keyLabels.C} = CENTER C
            <br />
            Touch: 点击/划过屏幕任意 Touch 区域（或按对应扇区按键）
            <br />
            Hold: 按住至音符结束（尾判 150ms 宽容）
            <br />
            Slide: 击打星标后沿箭头滑动至终点
          </p>
        </div>

        {/* Result */}
        {status === "finished" && (
          <div className="rounded-2xl border border-amber-400/30 bg-gradient-to-br from-amber-400/15 via-[#0B1929] to-cyan-400/10 p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-black text-amber-300">
                TRACK COMPLETE
              </p>
              <span
                className={`rounded-lg border px-2.5 py-0.5 text-base font-black ${rankBadgeStyle(
                  rank
                )}`}
              >
                {rank}
              </span>
            </div>

            <p className="mt-2 text-2xl font-black tabular-nums text-white">
              {achievementText}%
            </p>

            <p className="mt-2 text-xs text-slate-300">
              {hitCount} hits / {missCount} misses
            </p>

            <p className="mt-1 text-xs text-slate-300">
              Maximum combo: {maxCombo}
            </p>
          </div>
        )}
      </aside>
    </section>
  );
}
