import type { SoftCopy } from "./soft-copy";

const CRC_TABLE = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(bytes: readonly number[]): number {
  let c = 0xffffffff;
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

const u32 = (n: number) => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];

function chunk(type: string, data: readonly number[]): number[] {
  const body = [...type].map((letter) => letter.charCodeAt(0)).concat(data);
  return [...u32(data.length), ...body, ...u32(crc32(body))];
}

/** One uncompressed deflate block, all this few pixels need. */
function zlibStored(raw: readonly number[]): number[] {
  let a = 1;
  let b = 0;
  for (const byte of raw) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  const size = raw.length;
  const low = [size & 255, size >>> 8];
  return [0x78, 0x01, 1, ...low, ~low[0]! & 255, ~low[1]! & 255, ...raw, ...u32(b * 65536 + a)];
}

/**
 * The soft copy as a picture both phones can show: a PNG data URI written by
 * hand, so neither phone has to blur or photograph a view.
 */
export function pngUri({ width, height, color }: SoftCopy): string {
  const raw: number[] = [];
  for (let row = 0; row < height; row += 1) {
    raw.push(0);
    for (let i = row * width * 3; i < (row + 1) * width * 3; i += 1) {
      raw.push(Math.min(255, Math.max(0, Math.round(color[i]!))));
    }
  }
  const bytes = [
    137,
    80,
    78,
    71,
    13,
    10,
    26,
    10,
    ...chunk("IHDR", [...u32(width), ...u32(height), 8, 2, 0, 0, 0]),
    ...chunk("IDAT", zlibStored(raw)),
    ...chunk("IEND", []),
  ];
  let text = "";
  for (const byte of bytes) text += String.fromCharCode(byte);
  return `data:image/png;base64,${btoa(text)}`;
}
