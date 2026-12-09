import { parseMaidata, type Maidata } from "./simai-parser";
import { readZip } from "./zip-reader";

/**
 * Turns user-selected files into playable songs.
 *
 * Accepts any mix of:
 *   - AstroDX `.adx` packages / `.zip` song packs (one or many songs)
 *   - a song folder or a whole collection folder (webkitdirectory)
 *   - loose files: maidata.txt + track.mp3 (+ bg.jpg)
 */

export interface ImportedSong {
  id: string;
  folder: string;
  maidata: Maidata;
  hasAudio: boolean;
  hasCover: boolean;
  loadAudio: () => Promise<ArrayBuffer | null>;
  loadCover: () => Promise<Blob | null>;
}

interface VirtualFile {
  path: string;
  read: () => Promise<Blob>;
}

const AUDIO_EXT = /\.(mp3|ogg|wav|m4a|aac|flac|opus)$/i;
const IMAGE_EXT = /\.(png|jpe?g|webp|gif)$/i;

const MIME_BY_EXT: Record<string, string> = {
  mp3: "audio/mpeg",
  ogg: "audio/ogg",
  opus: "audio/ogg",
  wav: "audio/wav",
  m4a: "audio/mp4",
  aac: "audio/aac",
  flac: "audio/flac",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
};

function basename(path: string) {
  const index = path.lastIndexOf("/");
  return index >= 0 ? path.slice(index + 1) : path;
}

function dirname(path: string) {
  const index = path.lastIndexOf("/");
  return index >= 0 ? path.slice(0, index) : "";
}

function mimeOf(path: string) {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return MIME_BY_EXT[ext] ?? "application/octet-stream";
}

async function expandFiles(files: File[]): Promise<VirtualFile[]> {
  const result: VirtualFile[] = [];

  for (const file of files) {
    const path = (file.webkitRelativePath || file.name).replace(/\\/g, "/");

    if (/\.(zip|adx)$/i.test(file.name)) {
      const entries = await readZip(file);

      for (const entry of entries) {
        // Skip macOS metadata folders.
        if (entry.name.startsWith("__MACOSX/")) continue;

        result.push({
          path: `${path}/${entry.name}`,
          read: async () =>
            new Blob([await entry.read()], { type: mimeOf(entry.name) }),
        });
      }

      continue;
    }

    result.push({ path, read: async () => file });
  }

  return result;
}

function pickFile(
  candidates: VirtualFile[],
  preferred: RegExp,
  fallback: RegExp
) {
  return (
    candidates.find((item) => preferred.test(basename(item.path))) ??
    candidates.find((item) => fallback.test(basename(item.path))) ??
    null
  );
}

export async function importAstroDxFiles(
  files: File[]
): Promise<ImportedSong[]> {
  const virtualFiles = await expandFiles(files);

  const charts = virtualFiles.filter(
    (item) => basename(item.path).toLowerCase() === "maidata.txt"
  );

  const songs: ImportedSong[] = [];

  for (const chartFile of charts) {
    const folder = dirname(chartFile.path);
    const siblings = virtualFiles.filter(
      (item) => dirname(item.path) === folder
    );

    const audio = pickFile(siblings, /^track\.[a-z0-9]+$/i, AUDIO_EXT);
    const cover = pickFile(
      siblings,
      /^(bg|jacket|cover)\.(png|jpe?g|webp)$/i,
      IMAGE_EXT
    );

    const text = await (await chartFile.read()).text();
    const maidata = parseMaidata(text);

    if (maidata.levels.length === 0) continue;

    songs.push({
      id: `${folder || "song"}::${songs.length}`,
      folder: folder || basename(chartFile.path),
      maidata,
      hasAudio: Boolean(audio),
      hasCover: Boolean(cover),
      loadAudio: async () =>
        audio ? (await audio.read()).arrayBuffer() : null,
      loadCover: async () => (cover ? cover.read() : null),
    });
  }

  return songs;
}

/** Decodes audio once so it can be reused across retries / difficulties. */
export async function decodeAudio(data: ArrayBuffer): Promise<AudioBuffer> {
  const OfflineContext =
    window.OfflineAudioContext ||
    (
      window as typeof window & {
        webkitOfflineAudioContext?: typeof OfflineAudioContext;
      }
    ).webkitOfflineAudioContext;

  if (!OfflineContext) {
    throw new Error("当前浏览器不支持 Web Audio。");
  }

  const context = new OfflineContext(2, 1, 44100);

  try {
    return await context.decodeAudioData(data);
  } catch {
    throw new Error(
      "音频解码失败。Safari 不支持 .ogg，请换用 Chrome / Edge 或 mp3 音频。"
    );
  }
}
