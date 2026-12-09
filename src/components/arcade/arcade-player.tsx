"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import type { ChangeEvent, DragEvent } from "react";

import ArcadeStage, {
  DEFAULT_ARCADE_SETTINGS,
  type ArcadeSettings,
  type KeyPreset,
} from "./arcade-stage";
import { TEST_CHART } from "@/lib/arcade/chart/test-chart";
import { parseSimaiChart } from "@/lib/arcade/chart/simai-parser";
import {
  decodeAudio,
  importAstroDxFiles,
  type ImportedSong,
} from "@/lib/arcade/chart/astrodx-import";
import type { Chart } from "@/lib/arcade/types";

interface ActiveTrack {
  key: string;
  chart: Chart;
  audioBuffer: AudioBuffer | null;
  coverUrl: string | null;
  subtitle: string;
  warnings: string[];
}

const BUILTIN_TRACK: ActiveTrack = {
  key: "builtin:test",
  chart: TEST_CHART,
  audioBuffer: null,
  coverUrl: null,
  subtitle: `${TEST_CHART.artist} · 内置测试谱面`,
  warnings: [],
};

const LEVEL_COLORS: Record<number, string> = {
  1: "border-sky-400/50 bg-sky-400/15 text-sky-200",
  2: "border-emerald-400/50 bg-emerald-400/15 text-emerald-200",
  3: "border-amber-400/50 bg-amber-400/15 text-amber-200",
  4: "border-rose-400/50 bg-rose-400/15 text-rose-200",
  5: "border-purple-400/50 bg-purple-400/15 text-purple-200",
  6: "border-fuchsia-300/60 bg-fuchsia-400/20 text-fuchsia-100",
  7: "border-pink-400/50 bg-pink-400/15 text-pink-200",
};

const SETTINGS_STORAGE_KEY = "campus-arcade-settings-v1";
const settingsListeners = new Set<() => void>();
let cachedSettingsRaw: string | null = null;
let cachedSettingsValue: ArcadeSettings = DEFAULT_ARCADE_SETTINGS;

function subscribeSettings(listener: () => void) {
  settingsListeners.add(listener);
  return () => {
    settingsListeners.delete(listener);
  };
}

function getSettingsSnapshot(): ArcadeSettings {
  if (typeof window === "undefined") return DEFAULT_ARCADE_SETTINGS;

  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (raw === cachedSettingsRaw) return cachedSettingsValue;
    cachedSettingsRaw = raw;

    if (!raw) {
      cachedSettingsValue = DEFAULT_ARCADE_SETTINGS;
      return cachedSettingsValue;
    }

    const parsed = JSON.parse(raw) as Partial<ArcadeSettings>;
    cachedSettingsValue = {
      noteSpeed:
        typeof parsed.noteSpeed === "number" &&
        parsed.noteSpeed >= 1 &&
        parsed.noteSpeed <= 9.5
          ? parsed.noteSpeed
          : DEFAULT_ARCADE_SETTINGS.noteSpeed,
      audioOffsetMs:
        typeof parsed.audioOffsetMs === "number" &&
        parsed.audioOffsetMs >= -200 &&
        parsed.audioOffsetMs <= 200
          ? parsed.audioOffsetMs
          : DEFAULT_ARCADE_SETTINGS.audioOffsetMs,
      bgDim:
        typeof parsed.bgDim === "number" &&
        parsed.bgDim >= 0.3 &&
        parsed.bgDim <= 0.95
          ? parsed.bgDim
          : DEFAULT_ARCADE_SETTINGS.bgDim,
      keyPreset:
        parsed.keyPreset === "ring" || parsed.keyPreset === "rows"
          ? parsed.keyPreset
          : DEFAULT_ARCADE_SETTINGS.keyPreset,
    };

    return cachedSettingsValue;
  } catch {
    return DEFAULT_ARCADE_SETTINGS;
  }
}

function getServerSettingsSnapshot(): ArcadeSettings {
  return DEFAULT_ARCADE_SETTINGS;
}

export default function ArcadePlayer() {
  const [songs, setSongs] = useState<ImportedSong[]>([]);
  const [selectedSongId, setSelectedSongId] = useState<string | null>(null);
  const [selectedLevelIndex, setSelectedLevelIndex] = useState<number>(4);
  const [activeTrack, setActiveTrack] = useState<ActiveTrack>(BUILTIN_TRACK);
  const [loadingText, setLoadingText] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const settings = useSyncExternalStore(
    subscribeSettings,
    getSettingsSnapshot,
    getServerSettingsSnapshot
  );

  const updateSettings = useCallback(
    (patch: Partial<ArcadeSettings>) => {
      const next: ArcadeSettings = {
        ...getSettingsSnapshot(),
        ...patch,
      };
      const raw = JSON.stringify(next);
      cachedSettingsRaw = raw;
      cachedSettingsValue = next;

      try {
        window.localStorage.setItem(SETTINGS_STORAGE_KEY, raw);
      } catch {
        // Ignore storage quota or private mode errors.
      }

      for (const listener of settingsListeners) {
        listener();
      }
    },
    []
  );

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const folderInputRef = useRef<HTMLInputElement | null>(null);
  const loadSeqRef = useRef(0);
  const audioCacheRef = useRef(new Map<string, AudioBuffer | null>());
  const coverCacheRef = useRef(new Map<string, string | null>());

  // Clean up object URLs on unmount.
  useEffect(() => {
    const covers = coverCacheRef.current;

    return () => {
      for (const url of covers.values()) {
        if (url) URL.revokeObjectURL(url);
      }
      covers.clear();
    };
  }, []);

  const loadSongLevel = useCallback(
    async (song: ImportedSong, levelIndex: number) => {
      const level =
        song.maidata.levels.find((item) => item.index === levelIndex) ??
        song.maidata.levels[song.maidata.levels.length - 1];

      if (!level) return;

      const seq = loadSeqRef.current + 1;
      loadSeqRef.current = seq;

      setSelectedSongId(song.id);
      setSelectedLevelIndex(level.index);
      setImportError(null);
      setLoadingText(`正在加载 ${song.maidata.title} (${level.name})...`);

      try {
        const parsed = parseSimaiChart(level.text, {
          id: `${song.id}:${level.index}`,
          title: song.maidata.title,
          artist: song.maidata.artist,
          first: level.first,
          wholeBpm: song.maidata.wholeBpm,
        });

        let audioBuffer = audioCacheRef.current.get(song.id);
        const warnings = [...parsed.warnings];

        if (audioBuffer === undefined) {
          const rawAudio = await song.loadAudio();

          if (rawAudio) {
            try {
              audioBuffer = await decodeAudio(rawAudio);
            } catch (error) {
              audioBuffer = null;
              warnings.push(
                error instanceof Error ? error.message : "音频解码失败，已静音加载。"
              );
            }
          } else {
            audioBuffer = null;
            warnings.push("未找到音频文件（track.mp3 / track.ogg），将使用节拍器。");
          }

          audioCacheRef.current.set(song.id, audioBuffer);
        }

        let coverUrl = coverCacheRef.current.get(song.id);

        if (coverUrl === undefined) {
          const blob = await song.loadCover();
          coverUrl = blob ? URL.createObjectURL(blob) : null;
          coverCacheRef.current.set(song.id, coverUrl);
        }

        if (loadSeqRef.current !== seq) return;

        const levelTag = level.level
          ? `${level.name} ${level.level}`
          : level.name;

        setActiveTrack({
          key: `${song.id}:${level.index}:${seq}`,
          chart: parsed.chart,
          audioBuffer,
          coverUrl,
          subtitle: `${song.maidata.artist} · ${levelTag}`,
          warnings,
        });
      } catch (error) {
        if (loadSeqRef.current !== seq) return;
        setImportError(
          error instanceof Error ? error.message : "加载谱面失败。"
        );
      } finally {
        if (loadSeqRef.current === seq) {
          setLoadingText(null);
        }
      }
    },
    []
  );

  const handleFiles = useCallback(
    async (fileList: FileList | File[]) => {
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setImportError(null);
      setLoadingText("正在解析 AstroDX 谱面包...");

      try {
        const imported = await importAstroDxFiles(files);

        if (imported.length === 0) {
          setImportError(
            "未找到可用的 maidata.txt（请导入 AstroDX 的 .adx / .zip 谱面包或包含 maidata.txt 的文件夹）。"
          );
          setLoadingText(null);
          return;
        }

        setSongs((previous) => {
          const next = [...imported, ...previous];
          return next;
        });

        const firstSong = imported[0];
        const preferredLevel =
          firstSong.maidata.levels.find((item) => item.index === 4) ??
          firstSong.maidata.levels.find((item) => item.index === 5) ??
          firstSong.maidata.levels[0];

        await loadSongLevel(firstSong, preferredLevel.index);
      } catch (error) {
        setImportError(
          error instanceof Error ? error.message : "导入失败，请检查文件格式。"
        );
        setLoadingText(null);
      }
    },
    [loadSongLevel]
  );

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    if (event.target.files) {
      void handleFiles(event.target.files);
      event.target.value = "";
    }
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);

    if (event.dataTransfer.files?.length) {
      void handleFiles(event.dataTransfer.files);
    }
  };

  const selectBuiltin = () => {
    loadSeqRef.current += 1;
    setSelectedSongId(null);
    setImportError(null);
    setLoadingText(null);
    setActiveTrack(BUILTIN_TRACK);
  };

  const currentSong =
    songs.find((item) => item.id === selectedSongId) ?? null;

  return (
    <div className="space-y-5">
      {/* AstroDX import & song selector bar */}
      <div
        onDragOver={(event) => {
          event.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-2xl border p-4 transition ${
          isDragging
            ? "border-cyan-300 bg-cyan-400/15"
            : "border-white/10 bg-[#0B1929]"
        }`}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold tracking-[0.25em] text-cyan-300">
              ASTRODX / SIMAI CHART LOADER
            </p>
            <p className="mt-1 text-xs text-slate-400">
              拖入或选择 <code className="text-slate-200">.adx</code> /{" "}
              <code className="text-slate-200">.zip</code> 谱面包，或包含{" "}
              <code className="text-slate-200">maidata.txt</code> +{" "}
              <code className="text-slate-200">track.mp3</code>{" "}
              的文件夹（完全在浏览器本地读取，不上传服务器）。
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept=".adx,.zip,.txt,.mp3,.ogg,.wav,.m4a,.png,.jpg,.jpeg,.webp"
              onChange={handleFileChange}
              className="hidden"
            />
            <input
              ref={folderInputRef}
              type="file"
              multiple
              // @ts-expect-error webkitdirectory is a non-standard directory picker attribute
              webkitdirectory=""
              onChange={handleFileChange}
              className="hidden"
            />

            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="rounded-xl bg-cyan-400 px-3.5 py-2 text-xs font-black tracking-wider text-[#07111F] transition hover:bg-cyan-300"
            >
              导入 .adx / .zip
            </button>

            <button
              type="button"
              onClick={() => folderInputRef.current?.click()}
              className="rounded-xl border border-cyan-400/40 bg-cyan-400/10 px-3.5 py-2 text-xs font-bold text-cyan-200 transition hover:bg-cyan-400/20"
            >
              导入文件夹
            </button>

            {selectedSongId !== null && (
              <button
                type="button"
                onClick={selectBuiltin}
                className="rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-300 transition hover:bg-white/10"
              >
                切回内置谱面
              </button>
            )}
          </div>
        </div>

        {/* Song & difficulty picker */}
        {songs.length > 0 && (
          <div className="mt-4 flex flex-wrap items-center gap-3 border-t border-white/10 pt-3">
            <label className="flex items-center gap-2 text-xs text-slate-400">
              <span>曲目 ({songs.length})</span>
              <select
                value={selectedSongId ?? ""}
                onChange={(event) => {
                  const song = songs.find(
                    (item) => item.id === event.target.value
                  );
                  if (song) {
                    const level =
                      song.maidata.levels.find(
                        (item) => item.index === selectedLevelIndex
                      ) ?? song.maidata.levels[0];
                    void loadSongLevel(song, level.index);
                  }
                }}
                className="max-w-[260px] rounded-lg border border-white/15 bg-[#07111F] px-2.5 py-1.5 text-xs font-bold text-white focus:border-cyan-400 focus:outline-none"
              >
                {songs.map((song) => (
                  <option key={song.id} value={song.id}>
                    {song.maidata.title} — {song.maidata.artist}
                  </option>
                ))}
              </select>
            </label>

            {currentSong && (
              <div className="flex flex-wrap items-center gap-1.5">
                {currentSong.maidata.levels.map((level) => {
                  const active = level.index === selectedLevelIndex;
                  const tone =
                    LEVEL_COLORS[level.index] ??
                    "border-white/20 bg-white/10 text-white";

                  return (
                    <button
                      key={level.index}
                      type="button"
                      onClick={() =>
                        void loadSongLevel(currentSong, level.index)
                      }
                      className={`rounded-lg border px-2.5 py-1 text-xs font-black transition ${tone} ${
                        active
                          ? "ring-2 ring-white/80"
                          : "opacity-65 hover:opacity-100"
                      }`}
                    >
                      {level.name}
                      {level.level ? ` ${level.level}` : ""}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {loadingText && (
          <p className="mt-3 text-xs font-bold text-cyan-300">{loadingText}</p>
        )}

        {importError && (
          <p className="mt-3 text-xs font-bold text-rose-400">{importError}</p>
        )}

        {activeTrack.warnings.length > 0 && (
          <div className="mt-3 space-y-1 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-xs text-amber-200">
            {activeTrack.warnings.map((warning, index) => (
              <p key={index}>• {warning}</p>
            ))}
          </div>
        )}

        {/* Play settings bar: Note Speed, Audio Offset, Key Preset, BG Dim */}
        <div className="mt-4 grid gap-3 border-t border-white/10 pt-3 sm:grid-cols-2 lg:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs">
            <span className="flex items-center justify-between text-slate-400">
              <span>流速 (SPEED)</span>
              <span className="font-black tabular-nums text-cyan-300">
                {settings.noteSpeed.toFixed(1)}
              </span>
            </span>
            <input
              type="range"
              min={2}
              max={9.5}
              step={0.5}
              value={settings.noteSpeed}
              onChange={(event) =>
                updateSettings({
                  noteSpeed: Number(event.target.value),
                })
              }
              className="accent-cyan-400"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="flex items-center justify-between text-slate-400">
              <span>音频延迟 (OFFSET)</span>
              <span className="font-black tabular-nums text-amber-300">
                {settings.audioOffsetMs >= 0
                  ? `+${settings.audioOffsetMs}ms`
                  : `${settings.audioOffsetMs}ms`}
              </span>
            </span>
            <input
              type="range"
              min={-200}
              max={200}
              step={5}
              value={settings.audioOffsetMs}
              onChange={(event) =>
                updateSettings({
                  audioOffsetMs: Number(event.target.value),
                })
              }
              className="accent-amber-400"
            />
          </label>

          <label className="flex flex-col gap-1 text-xs">
            <span className="flex items-center justify-between text-slate-400">
              <span>背景暗度 (DIM)</span>
              <span className="font-black tabular-nums text-slate-200">
                {Math.round(settings.bgDim * 100)}%
              </span>
            </span>
            <input
              type="range"
              min={0.35}
              max={0.95}
              step={0.05}
              value={settings.bgDim}
              onChange={(event) =>
                updateSettings({
                  bgDim: Number(event.target.value),
                })
              }
              className="accent-pink-400"
            />
          </label>

          <div className="flex flex-col gap-1 text-xs">
            <span className="text-slate-400">键位预设 (KEYS)</span>
            <div className="grid grid-cols-2 gap-1.5">
              {(
                [
                  { id: "ring", label: "环形 EDCXZAQW" },
                  { id: "rows", label: "横排 QWER/UIOP" },
                ] as { id: KeyPreset; label: string }[]
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() =>
                    updateSettings({ keyPreset: preset.id })
                  }
                  className={`rounded-lg border px-2 py-1 text-[11px] font-bold transition ${
                    settings.keyPreset === preset.id
                      ? "border-cyan-300 bg-cyan-400/20 text-cyan-200"
                      : "border-white/15 bg-white/5 text-slate-400 hover:bg-white/10"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      <ArcadeStage
        key={activeTrack.key}
        chart={activeTrack.chart}
        audioBuffer={activeTrack.audioBuffer}
        coverUrl={activeTrack.coverUrl}
        subtitle={activeTrack.subtitle}
        settings={settings}
      />
    </div>
  );
}
