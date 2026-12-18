// Generates the app icons as PNG with no dependencies.
// Design: black field, four colored "metro lines" (R, L, W, S) converging on a
// white station ring. Run: node tools/gen-icons.mjs

import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const INK = [10, 10, 10];
const WHITE = [255, 255, 255];
const LINES = [[0, 87, 184], [0, 117, 78], [200, 16, 46], [229, 168, 0]]; // R L W S

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size, pixel) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      // 4×4 supersampling for smooth edges
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < 4; sy++) for (let sx = 0; sx < 4; sx++) {
        const c = pixel(x + (sx + 0.5) / 4, y + (sy + 0.5) / 4, size);
        r += c[0]; g += c[1]; b += c[2];
      }
      r = Math.round(r / 16); g = Math.round(g / 16); b = Math.round(b / 16);
      const i = y * (size * 3 + 1) + 1 + x * 3;
      raw[i] = r; raw[i + 1] = g; raw[i + 2] = b;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 2; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** @param pad fraction of the icon kept clear around the artwork (maskable safe zone) */
function design(pad) {
  return (x, y, size) => {
    const u = x / size, v = y / size;
    const s = 1 - 2 * pad;                    // artwork scale
    const ax = (u - pad) / s, ay = (v - pad) / s; // artwork coords 0..1
    const cx = 0.5, cy = 0.62, R = 0.17, ring = 0.055;
    const d = Math.hypot(ax - cx, ay - cy);
    if (d <= R) return d >= R - ring ? WHITE : INK; // station ring
    // four parallel vertical lines rising from the station
    const lw = 0.07, gap = 0.035;
    const totalW = 4 * lw + 3 * gap;
    const x0 = cx - totalW / 2;
    if (ay >= 0.2 && ay <= cy) {
      for (let i = 0; i < 4; i++) {
        const lx = x0 + i * (lw + gap);
        if (ax >= lx && ax < lx + lw) return LINES[i];
      }
    }
    return INK;
  };
}

mkdirSync('icons', { recursive: true });
const out = [
  ['icons/icon-192.png', 192, 0.08],
  ['icons/icon-512.png', 512, 0.08],
  ['icons/apple-touch-icon.png', 180, 0.08],
  ['icons/icon-maskable-512.png', 512, 0.18],
];
for (const [file, size, pad] of out) {
  writeFileSync(file, png(size, design(pad)));
  console.log('wrote', file);
}
