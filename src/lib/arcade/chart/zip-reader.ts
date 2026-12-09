/**
 * Minimal, dependency-free ZIP reader for the browser.
 *
 * Supports "stored" (0) and "deflate" (8) entries, which covers AstroDX
 * `.adx` packages and normal `.zip` song packs. Deflate is decoded with the
 * native `DecompressionStream("deflate-raw")` API.
 */

export interface ZipEntry {
  name: string;
  size: number;
  read: () => Promise<Uint8Array<ArrayBuffer>>;
}

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;

async function inflateRaw(
  data: Uint8Array<ArrayBuffer>
): Promise<Uint8Array<ArrayBuffer>> {
  if (typeof DecompressionStream === "undefined") {
    throw new Error("当前浏览器不支持解压 zip，请改用“导入文件夹”。");
  }

  const stream = new Blob([data])
    .stream()
    .pipeThrough(new DecompressionStream("deflate-raw"));

  return new Uint8Array(await new Response(stream).arrayBuffer());
}

export async function readZip(file: Blob): Promise<ZipEntry[]> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const view = new DataView(bytes.buffer);

  let eocd = -1;
  const minOffset = Math.max(0, bytes.length - 65557);

  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }

  if (eocd < 0) {
    throw new Error("不是有效的 zip / adx 文件。");
  }

  const entryCount = view.getUint16(eocd + 10, true);
  const centralOffset = view.getUint32(eocd + 16, true);

  if (centralOffset === 0xffffffff) {
    throw new Error("暂不支持 ZIP64 格式的压缩包。");
  }

  const decoder = new TextDecoder("utf-8");
  const entries: ZipEntry[] = [];
  let pointer = centralOffset;

  for (let index = 0; index < entryCount; index += 1) {
    if (view.getUint32(pointer, true) !== CENTRAL_SIGNATURE) break;

    const method = view.getUint16(pointer + 10, true);
    const compressedSize = view.getUint32(pointer + 20, true);
    const size = view.getUint32(pointer + 24, true);
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const localOffset = view.getUint32(pointer + 42, true);

    const name = decoder
      .decode(bytes.subarray(pointer + 46, pointer + 46 + nameLength))
      .replace(/\\/g, "/");

    pointer += 46 + nameLength + extraLength + commentLength;

    if (name.endsWith("/")) continue;

    entries.push({
      name,
      size,
      read: async () => {
        if (view.getUint32(localOffset, true) !== LOCAL_SIGNATURE) {
          throw new Error(`压缩包条目损坏：${name}`);
        }

        const localNameLength = view.getUint16(localOffset + 26, true);
        const localExtraLength = view.getUint16(localOffset + 28, true);
        const dataStart =
          localOffset + 30 + localNameLength + localExtraLength;

        const data = bytes.slice(dataStart, dataStart + compressedSize);

        if (method === 0) return data;
        if (method === 8) return inflateRaw(data);

        throw new Error(`不支持的压缩方式 (${method})：${name}`);
      },
    });
  }

  return entries;
}
