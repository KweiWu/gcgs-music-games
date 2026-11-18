
"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import type { PointerEvent } from "react";

import type {
  Judgment,
  ZoneId,
} from "@/lib/arcade/types";

import { TEST_CHART } from "@/lib/arcade/chart/test-chart";
import { GameClock } from "@/lib/arcade/engine/game-clock";
import { calculateJudgment } from "@/lib/arcade/engine/judgment-engine";
import {
  getNearestSlideZone,
  getSlidePath,
  getSlideProgress,
} from "@/lib/arcade/engine/slide-engine";

const ZONES: {
  id: ZoneId;
  key: string;
  x: number;
  y: number;
}[] = [
  { id: "A1", key: "Q", x: 50, y: 8 },
  { id: "A2", key: "W", x: 80, y: 20 },
  { id: "A3", key: "E", x: 92, y: 50 },
  { id: "A4", key: "R", x: 80, y: 80 },
  { id: "A5", key: "U", x: 50, y: 92 },
  { id: "A6", key: "I", x: 20, y: 80 },
  { id: "A7", key: "O", x: 8, y: 50 },
  { id: "A8", key: "P", x: 20, y: 20 },
];

const KEY_MAP: Record<string, ZoneId> = {
  q: "A1",
  w: "A2",
  e: "A3",
  r: "A4",
  u: "A5",
  i: "A6",
  o: "A7",
  p: "A8",
  " ": "C",
};

const TAP_NOTES = TEST_CHART.notes.filter(
  (note) => note.type === "tap"
);

const HOLD_NOTES = TEST_CHART.notes.filter(
  (note) => note.type === "hold"
);

const SLIDE_NOTES = TEST_CHART.notes.filter(
  (note) => note.type === "slide"
);

const PLAYABLE_NOTES = TEST_CHART.notes;
const TOTAL_NOTES = PLAYABLE_NOTES.length;

const APPROACH_TIME = 1800;
const BEAT_MS = 60000 / TEST_CHART.bpm;
const JUDGMENT_WINDOW = 150;

type GameStatus =
  | "idle"
  | "countdown"
  | "playing"
  | "paused"
  | "finished";

interface ActiveHold {
  noteId: string;
  zone: ZoneId;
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

export default function ArcadeStage() {
  const clock = useMemo(() => new GameClock(), []);

  const [status, setStatus] = useState<GameStatus>("idle");
  const [countdown, setCountdown] = useState(3);
  const [frameTime, setFrameTime] = useState(-TEST_CHART.offset);

  const [activeZones, setActiveZones] = useState<ZoneId[]>([]);
  const [hitCount, setHitCount] = useState(0);
  const [missCount, setMissCount] = useState(0);
  const [judgedCount, setJudgedCount] = useState(0);
  const [combo, setCombo] = useState(0);
  const [maxCombo, setMaxCombo] = useState(0);

  const [judgments, setJudgments] =
    useState<Record<Judgment, number>>(INITIAL_JUDGMENTS);

  const [lastJudgment, setLastJudgment] = useState("READY");
  const [lastInput, setLastInput] = useState("NONE");
  const [errorMessage, setErrorMessage] = useState("");

  const statusRef = useRef<GameStatus>("idle");

  const judgedNotesRef = useRef(new Set<string>());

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

  // Register a successful note.
  const registerHit = useCallback((judgment: Judgment) => {
    setHitCount((value) => value + 1);
    setJudgedCount((value) => value + 1);

    setJudgments((current) => ({
      ...current,
      [judgment]: current[judgment] + 1,
    }));

    setLastJudgment(judgmentLabel(judgment));

    comboRef.current += 1;
    setCombo(comboRef.current);

    setMaxCombo((current) =>
      Math.max(current, comboRef.current)
    );
  }, []);

  // Register a miss.
  const registerMiss = useCallback(() => {
    setMissCount((value) => value + 1);
    setJudgedCount((value) => value + 1);

    setJudgments((current) => ({
      ...current,
      miss: current.miss + 1,
    }));

    setLastJudgment("MISS");

    comboRef.current = 0;
    setCombo(0);
  }, []);

  // Finish a Hold note successfully.
  const completeHold = useCallback(
    (noteId: string) => {
      const hold = activeHoldsRef.current.get(noteId);

      if (!hold) return;

      activeHoldsRef.current.delete(noteId);
      judgedNotesRef.current.add(noteId);

      registerHit(hold.judgment);
    },
    [registerHit]
  );

  // Fail a Hold note.
  const failHold = useCallback(
    (noteId: string) => {
      if (!activeHoldsRef.current.has(noteId)) return;

      activeHoldsRef.current.delete(noteId);
      judgedNotesRef.current.add(noteId);

      registerMiss();
    },
    [registerMiss]
  );

  // Finish a Slide note successfully.
  const completeSlide = useCallback(
    (noteId: string, endOffset: number) => {
      const slide = activeSlidesRef.current.get(noteId);

      if (!slide) return;

      const endJudgment = calculateJudgment(endOffset);

      if (endJudgment === "miss") {
        activeSlidesRef.current.delete(noteId);
        judgedNotesRef.current.add(noteId);
        registerMiss();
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

      registerHit(finalJudgment);
      setLastJudgment(
        `SLIDE ${judgmentLabel(finalJudgment)}`
      );
    },
    [registerHit, registerMiss]
  );

  // Fail a Slide note.
  const failSlide = useCallback(
    (noteId: string) => {
      if (!activeSlidesRef.current.has(noteId)) return;

      activeSlidesRef.current.delete(noteId);
      judgedNotesRef.current.add(noteId);

      registerMiss();
    },
    [registerMiss]
  );

  // Handle Tap, Hold and Slide input.
  const recordHit = useCallback(
    (zone: ZoneId, source: string) => {
      if (statusRef.current !== "playing") return;

      const chartTime =
        clock.getTimeMs() - TEST_CHART.offset;

      setLastInput(zone);

      // Keyboard Slide endpoint input.
      if (source.startsWith("keyboard:")) {
        for (const [noteId, slide] of activeSlidesRef.current) {
          if (slide.endZone !== zone) continue;
          if (slide.pointerId !== null) continue;

          const note = SLIDE_NOTES.find(
            (item) => item.id === noteId
          );

          if (!note) continue;

          const endTime = note.time + note.duration;
          const endOffset = chartTime - endTime;

          if (Math.abs(endOffset) <= JUDGMENT_WINDOW) {
            completeSlide(noteId, endOffset);
            return;
          }
        }
      }

      const candidates = PLAYABLE_NOTES
        .filter(
          (note) =>
            note.zone === zone &&
            !judgedNotesRef.current.has(note.id) &&
            !activeHoldsRef.current.has(note.id) &&
            !activeSlidesRef.current.has(note.id)
        )
        .map((note) => ({
          note,
          offset: chartTime - note.time,
        }))
        .filter(
          (item) =>
            Math.abs(item.offset) <= JUDGMENT_WINDOW
        )
        .sort(
          (a, b) =>
            Math.abs(a.offset) - Math.abs(b.offset)
        );

      const candidate = candidates[0];

      if (!candidate) return;

      const { note, offset } = candidate;
      const judgment = calculateJudgment(offset);

      if (judgment === "miss") return;

      // Tap: judge immediately.
      if (note.type === "tap") {
        judgedNotesRef.current.add(note.id);
        registerHit(judgment);
        return;
      }

      // Hold: start holding, but do not score yet.
      if (note.type === "hold") {
        activeHoldsRef.current.set(note.id, {
          noteId: note.id,
          zone: note.zone,
          judgment,
          offset,
        });

        setLastJudgment("HOLD START");
        return;
      }

      // Slide: register the start and track its input source.
      if (note.type === "slide" && note.endZone) {
        const pointerMatch = source.match(/^pointer:(\d+)$/);

        activeSlidesRef.current.set(note.id, {
          noteId: note.id,
          startZone: note.zone,
          endZone: note.endZone,
          judgment,
          source,
          pointerId: pointerMatch
            ? Number(pointerMatch[1])
            : null,
          reachedEnd: false,
        });

        setLastJudgment("SLIDE START");
      }
    },
    [clock, completeSlide, registerHit]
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
        clock.getTimeMs() - TEST_CHART.offset;

      // Releasing before the Hold end causes MISS.
      for (const [noteId, hold] of activeHoldsRef.current) {
        if (hold.zone !== zone) continue;

        const note = HOLD_NOTES.find(
          (item) => item.id === noteId
        );

        if (!note) continue;

        const holdEnd = note.time + note.duration;

        if (chartTime < holdEnd) {
          failHold(noteId);
        } else {
          completeHold(noteId);
        }
      }
    },
    [clock, completeHold, failHold, isZonePressed]
  );

  // Reset all gameplay data.
  const resetGameData = useCallback(() => {
    judgedNotesRef.current.clear();
    activeHoldsRef.current.clear();
    activeSlidesRef.current.clear();

    comboRef.current = 0;
    nextBeatRef.current = 0;

    setFrameTime(-TEST_CHART.offset);

    setHitCount(0);
    setMissCount(0);
    setJudgedCount(0);

    setCombo(0);
    setMaxCombo(0);

    setJudgments({ ...INITIAL_JUDGMENTS });

    setLastJudgment("READY");
    setLastInput("NONE");
    setErrorMessage("");

    clearPressedSources();
    clock.reset();
  }, [clearPressedSources, clock]);

  // Start the actual audio clock.
  const beginPlayback = useCallback(async () => {
    try {
      clock.reset();
      await clock.start();

      setFrameTime(-TEST_CHART.offset);
      setStatus("playing");
    } catch {
      setErrorMessage(
        "Audio could not start. Please check your browser audio permissions."
      );

      setStatus("idle");
    }
  }, [clock]);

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
      const zone = KEY_MAP[key];

      if (!zone || event.repeat) return;

      event.preventDefault();
      pressZone(zone, `keyboard:${key}`);
    }

    function handleKeyUp(event: KeyboardEvent) {
      const key = event.key.toLowerCase();
      const zone = KEY_MAP[key];

      if (zone) {
        releaseZone(zone, `keyboard:${key}`);
      }
    }

    function handleBlur() {
      clearPressedSources();
    }

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    window.addEventListener("blur", handleBlur);

    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
      window.removeEventListener("blur", handleBlur);
    };
  }, [pressZone, releaseZone, clearPressedSources]);

  // Game loop.
  // AudioContext is the clock; RAF only updates visuals.
  useEffect(() => {
    if (status !== "playing") return;

    let animationId = 0;

    function frame() {
      const chartTime =
        clock.getTimeMs() - TEST_CHART.offset;

      setFrameTime(chartTime);

      // Beat clicks.
      if (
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
          registerMiss();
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
          registerMiss();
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
          registerMiss();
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
          if (isZonePressed(hold.zone)) {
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

        // Keyboard endpoint input is handled in recordHit.
        // Touch endpoint is detected by pointer movement.
        if (
          slide.pointerId !== null &&
          slide.reachedEnd &&
          endOffset >= -JUDGMENT_WINDOW &&
          endOffset <= JUDGMENT_WINDOW
        ) {
          completeSlide(noteId, endOffset);
          continue;
        }

        if (endOffset > JUDGMENT_WINDOW) {
          failSlide(noteId);
        }
      }

      // Finish after every note has been judged.
      const lastNoteEnd = Math.max(
        ...PLAYABLE_NOTES.map(
          (note) => note.time + note.duration
        )
      );

      if (
        judgedNotesRef.current.size >= TOTAL_NOTES &&
        chartTime > lastNoteEnd + 1500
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

      clock.pause();
    };
  }, [clock]);

  // Pointer input.
  const handlePointerDown = (
    event: PointerEvent<HTMLButtonElement>,
    zone: ZoneId
  ) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);

    pressZone(zone, `pointer:${event.pointerId}`);
  };

  const handlePointerUp = (
    event: PointerEvent<HTMLButtonElement>,
    zone: ZoneId
  ) => {
    event.preventDefault();

    releaseZone(zone, `pointer:${event.pointerId}`);

    // A Slide must reach its endpoint before the finger is released.
    for (const [noteId, slide] of activeSlidesRef.current) {
      if (slide.pointerId !== event.pointerId) continue;

      if (slide.reachedEnd) {
        // Keep the completed gesture alive until its timing window.
        slide.pointerId = null;
        slide.source = "pointer-completed";
      } else {
        failSlide(noteId);
      }
    }
  };

  // Track captured pointer movement across the entire arena.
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

    const nearestZone = getNearestSlideZone(point, 12);

    if (!nearestZone) return;

    for (const slide of activeSlidesRef.current.values()) {
      if (slide.pointerId !== event.pointerId) continue;

      if (nearestZone === slide.endZone) {
        slide.reachedEnd = true;
      }
    }
  };

  const accuracy =
    TOTAL_NOTES > 0
      ? ((hitCount / TOTAL_NOTES) * 100).toFixed(1)
      : "0.0";

  // Notes currently visible on the radial track.
  const displayNotes = PLAYABLE_NOTES.filter((note) => {
    if (judgedNotesRef.current.has(note.id)) return false;

    const visibleEnd =
      note.type === "hold" || note.type === "slide"
        ? note.time + note.duration
        : note.time;

    return (
      frameTime >= note.time - APPROACH_TIME &&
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
    <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_280px]">
      {/* Game field */}
      <div className="relative flex min-h-[520px] items-center justify-center overflow-hidden rounded-3xl border border-white/10 bg-[#0B1929] p-5 md:min-h-[650px]">
        <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,rgba(16,185,220,0.16),transparent_58%)]" />

        <div
          ref={arenaRef}
          onPointerMove={handleArenaPointerMove}
          className="relative aspect-square w-full max-w-[580px]"
        >
          <div className="absolute inset-[8%] rounded-full border border-cyan-400/25 shadow-[0_0_60px_rgba(34,211,238,0.06)]" />

          <div className="absolute inset-[17%] rounded-full border border-cyan-300/15" />

          <div className="absolute inset-[3%] rounded-full border border-dashed border-white/10" />

          {/* Moving Tap, Hold and Slide notes */}
          {displayNotes.map((note) => {
            const zone = ZONES.find(
              (item) => item.id === note.zone
            );

            const targetX = zone?.x ?? 50;
            const targetY = zone?.y ?? 50;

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
                (frameTime - (note.time - APPROACH_TIME)) /
                  APPROACH_TIME
              )
            );

            // Hold and Slide start progress.
            const startProgress = Math.max(
              0,
              Math.min(
                1,
                (frameTime - (note.time - APPROACH_TIME)) /
                  APPROACH_TIME
              )
            );

            // Hold end progress.
            const holdEndTime = note.time + note.duration;

            const endProgress = Math.max(
              0,
              Math.min(
                1,
                (frameTime - (holdEndTime - APPROACH_TIME)) /
                  APPROACH_TIME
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

            // Slide path and moving head.
            const slideEndZone = note.endZone;
            const slidePath = isSlide && slideEndZone
              ? getSlidePath(note.zone, slideEndZone)
              : null;

            const slideEndTime = note.time + note.duration;

            const slideProgress = slidePath
              ? getSlideProgress(
                  frameTime,
                  note.time,
                  note.duration,
                  slidePath
                )
              : null;

            if (isSlide && slidePath && slideProgress) {
              if (frameTime < note.time) {
                x = 50 + dx * startRadius;
                y = 50 + dy * startRadius;
              } else {
                x = slideProgress.x;
                y = slideProgress.y;
              }
            }

            const slideDx = slidePath
              ? slidePath.end.x - slidePath.start.x
              : 0;

            const slideDy = slidePath
              ? slidePath.end.y - slidePath.start.y
              : 0;

            const slideLength = Math.hypot(
              slideDx,
              slideDy
            );

            const slideAngle =
              Math.atan2(slideDy, slideDx) *
              (180 / Math.PI);

            const slideHeadActive =
              isSliding ||
              (isSlide && frameTime >= note.time);

            const slideLabel =
              note.endZone
                ? `${note.zone} → ${note.endZone}`
                : "SLIDE";

            return (
              <Fragment key={note.id}>
                {/* Hold duration bar */}
                {isHold && holdLength > 0 && (
                  <div
                    className={`pointer-events-none absolute z-10 rounded-full border border-cyan-200/70 ${
                      isHolding
                        ? "bg-cyan-200/70 shadow-[0_0_24px_rgba(34,211,238,0.95)]"
                        : "bg-cyan-400/35 shadow-[0_0_16px_rgba(34,211,238,0.55)]"
                    }`}
                    style={{
                      left: `${holdX}%`,
                      top: `${holdY}%`,
                      width: `${holdLength}%`,
                      height: isHolding ? "3.5%" : "2.8%",
                      minHeight: "8px",
                      transform: `translateY(-50%) rotate(${holdAngle}deg)`,
                      transformOrigin: "0% 50%",
                    }}
                  />
                )}

                {/* Slide trajectory */}
                {isSlide && slidePath && (
                  <>
                    <div
                      className={`pointer-events-none absolute z-10 rounded-full ${
                        slideHeadActive
                          ? "bg-fuchsia-300/70 shadow-[0_0_18px_rgba(217,70,239,0.9)]"
                          : "bg-fuchsia-400/30"
                      }`}
                      style={{
                        left: `${slidePath.start.x}%`,
                        top: `${slidePath.start.y}%`,
                        width: `${slideLength}%`,
                        height: "1.2%",
                        minHeight: "4px",
                        transform: `translateY(-50%) rotate(${slideAngle}deg)`,
                        transformOrigin: "0% 50%",
                      }}
                    />

                    {/* Slide endpoint */}
                    <div
                      className="pointer-events-none absolute z-20 flex h-[9%] w-[9%] items-center justify-center rounded-full border-[3px] border-fuchsia-300 bg-fuchsia-500/20 text-[10px] font-black text-fuchsia-100 shadow-[0_0_22px_rgba(217,70,239,0.7)]"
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
                        className="pointer-events-none absolute z-30 -translate-x-1/2 -translate-y-1/2 rounded-md bg-fuchsia-950/90 px-2 py-1 text-[9px] font-black text-fuchsia-200"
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
                <div
                  className={`pointer-events-none absolute z-30 flex items-center justify-center rounded-full font-black ${
                    isHold
                      ? "h-[9%] w-[9%] border-[3px] border-cyan-200 bg-cyan-300 text-cyan-950 shadow-[0_0_25px_rgba(34,211,238,0.8)]"
                      : isSlide
                        ? "h-[8%] w-[8%] border-[3px] border-fuchsia-200 bg-fuchsia-500 text-white shadow-[0_0_28px_rgba(217,70,239,0.9)]"
                        : "h-[7%] w-[7%] border-2 border-yellow-300 bg-yellow-300/20 text-yellow-100 shadow-[0_0_25px_rgba(250,204,21,0.7)]"
                  } ${
                    isHolding || isSliding
                      ? "scale-110 ring-4 ring-cyan-300/50"
                      : ""
                  }`}
                  style={{
                    left: `${x}%`,
                    top: `${y}%`,
                    transform: "translate(-50%, -50%)",
                  }}
                >
                  {isHold
                    ? "H"
                    : isSlide
                      ? "S"
                      : note.zone === "C"
                        ? "C"
                        : note.zone.slice(1)}
                </div>
              </Fragment>
            );
          })}

          {/* Center C */}
          <div className="absolute left-1/2 top-1/2 z-20 flex h-[25%] w-[25%] -translate-x-1/2 -translate-y-1/2 items-center justify-center">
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
              className={`flex h-full w-full touch-none flex-col items-center justify-center rounded-full border-2 transition-all duration-75 ${
                activeZones.includes("C")
                  ? "scale-95 border-white bg-cyan-300 text-[#07111F] shadow-[0_0_45px_rgba(34,211,238,0.9)]"
                  : "border-cyan-400/50 bg-[#102B40] text-cyan-200 shadow-[0_0_30px_rgba(34,211,238,0.12)]"
              }`}
            >
              <span className="text-3xl font-black md:text-5xl">
                C
              </span>

              <span className="mt-1 text-[9px] font-bold tracking-widest md:text-xs">
                SPACE
              </span>
            </button>
          </div>

          {/* Eight directions */}
          {ZONES.map((zone) => {
            const active = activeZones.includes(zone.id);

            return (
              <button
                key={zone.id}
                type="button"
                aria-label={`${zone.id} zone`}
                onPointerDown={(event) =>
                  handlePointerDown(event, zone.id)
                }
                onPointerUp={(event) =>
                  handlePointerUp(event, zone.id)
                }
                onPointerCancel={(event) =>
                  handlePointerUp(event, zone.id)
                }
                style={{
                  left: `${zone.x}%`,
                  top: `${zone.y}%`,
                }}
                className={`absolute z-20 flex h-[17%] w-[17%] -translate-x-1/2 -translate-y-1/2 touch-none select-none flex-col items-center justify-center rounded-full border-2 transition-all duration-75 ${
                  active
                    ? "scale-90 border-white bg-cyan-300 text-[#07111F] shadow-[0_0_40px_rgba(34,211,238,0.95)]"
                    : "border-cyan-400/50 bg-[#102B40] text-cyan-100 shadow-[0_0_22px_rgba(34,211,238,0.12)] hover:border-cyan-300"
                }`}
              >
                <span className="text-xl font-black md:text-3xl">
                  {zone.id}
                </span>

                <span className="mt-1 text-[10px] font-bold tracking-widest opacity-70 md:text-xs">
                  {zone.key}
                </span>
              </button>
            );
          })}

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
                      ? "NEON PULSE"
                      : status === "paused"
                        ? "GAME PAUSED"
                        : "TRACK CLEAR"}
                  </p>
                )}

                <p className="mt-2 text-xs text-slate-400">
                  {status === "idle"
                    ? "Press START GAME to begin"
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
              <p className="text-xs text-slate-500">ACCURACY</p>

              <p className="mt-1 text-3xl font-black text-cyan-300">
                {accuracy}%
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">COMBO</p>

              <p className="mt-1 text-3xl font-black text-white">
                {combo}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">MAX COMBO</p>

              <p className="mt-1 text-2xl font-black text-white">
                {maxCombo}
              </p>
            </div>

            <div>
              <p className="text-xs text-slate-500">PROGRESS</p>

              <p className="mt-1 text-2xl font-black text-white">
                {judgedCount}/{TOTAL_NOTES}
              </p>
            </div>
          </div>

          <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-cyan-400 transition-all"
              style={{
                width: `${(judgedCount / TOTAL_NOTES) * 100}%`,
              }}
            />
          </div>

          <div className="mt-4 flex justify-between text-xs text-slate-500">
            <span>TAP: {TAP_NOTES.length}</span>
            <span>HOLD: {HOLD_NOTES.length}</span>
            <span>SLIDE: {SLIDE_NOTES.length}</span>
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
            Q W E R / U I O P = A1-A8
            <br />
            SPACE = CENTER C
            <br />
            Hold the button until the Hold note ends.
            <br />
            Slide: start at the first zone and move to the endpoint.
            <br />
            Keyboard Slide: press start zone, then endpoint.
            <br />
            Touch screen is also supported.
          </p>
        </div>

        {/* Result */}
        {status === "finished" && (
          <div className="rounded-2xl border border-green-400/30 bg-green-400/10 p-5">
            <p className="text-sm font-black text-green-300">
              TRACK COMPLETE
            </p>

            <p className="mt-2 text-xs text-slate-300">
              {hitCount} hits / {missCount} misses
            </p>

            <p className="mt-2 text-xs text-slate-300">
              Maximum combo: {maxCombo}
            </p>
          </div>
        )}
      </aside>
    </section>
  );
}
