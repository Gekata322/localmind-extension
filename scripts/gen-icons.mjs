// Generates the LocalMind placeholder icons (pure Node, no dependencies):
// public/icon/16.png, 32.png, 48.png, 128.png + public/icon.svg
//
// The design is an indigo-violet gradient rounded square with a white
// "neural node" motif (a central dot connected to three satellite dots).
// Raster icons are encoded with a minimal PNG writer built on node:zlib.

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT_DIR = join(ROOT, 'public', 'icon');
const SIZES = [16, 32, 48, 128];

/* --------------------------- PNG encoding ---------------------------- */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let crc = -1;
  for (let i = 0; i < buffer.length; i += 1) {
    crc = (crc >>> 8) ^ CRC_TABLE[(crc ^ buffer[i]) & 0xff];
  }
  return (crc ^ -1) >>> 0;
}

function pngChunk(type, data) {
  const typeAndData = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(size, pixels) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); // width
  ihdr.writeUInt32BE(size, 4); // height
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type: RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y += 1) {
    raw[y * (size * 4 + 1)] = 0; // filter type: none
    pixels.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const idat = deflateSync(raw, { level: 9 });
  return Buffer.concat([signature, pngChunk('IHDR', ihdr), pngChunk('IDAT', idat), pngChunk('IEND', Buffer.alloc(0))]);
}

/* ---------------------------- rasterizer ----------------------------- */

function mix(a, b, t) {
  return a + (b - a) * t;
}

function drawIcon(size) {
  const pixels = Buffer.alloc(size * size * 4);
  const SAMPLES = 3; // 3x3 supersampling for smooth edges
  const half = size / 2;
  const radius = size * 0.24;

  const insideRoundedRect = (x, y) => {
    const dx = Math.abs(x - half) - (half - radius);
    const dy = Math.abs(y - half) - (half - radius);
    const outside = Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - radius;
    return outside <= 0;
  };

  const segmentDistance = (px, py, ax, ay, bx, by) => {
    const abx = bx - ax;
    const aby = by - ay;
    const t = Math.max(0, Math.min(1, ((px - ax) * abx + (py - ay) * aby) / (abx * abx + aby * aby)));
    return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
  };

  const center = { x: size * 0.5, y: size * 0.46, r: size * 0.11 };
  const nodes = [
    { x: size * 0.3, y: size * 0.3, r: size * 0.065 },
    { x: size * 0.7, y: size * 0.33, r: size * 0.065 },
    { x: size * 0.52, y: size * 0.72, r: size * 0.065 },
  ];
  const lineWidth = size * 0.045;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      let background = 0;
      let foreground = 0;
      for (let sy = 0; sy < SAMPLES; sy += 1) {
        for (let sx = 0; sx < SAMPLES; sx += 1) {
          const px = x + (sx + 0.5) / SAMPLES;
          const py = y + (sy + 0.5) / SAMPLES;
          if (!insideRoundedRect(px, py)) continue;
          background += 1;
          const onLine = nodes.some((node) => segmentDistance(px, py, center.x, center.y, node.x, node.y) <= lineWidth / 2);
          const onDot =
            Math.hypot(px - center.x, py - center.y) <= center.r ||
            nodes.some((node) => Math.hypot(px - node.x, py - node.y) <= node.r);
          if (onLine || onDot) foreground += 1;
        }
      }

      const bgCoverage = background / (SAMPLES * SAMPLES);
      const fgCoverage = foreground / (SAMPLES * SAMPLES);
      const t = Math.min(1, Math.max(0, y / size));
      const r = Math.round(mix(139, 79, t)); // #8B5CF6 -> #4F46E5
      const g = Math.round(mix(92, 70, t));
      const b = Math.round(mix(246, 229, t));
      const index = (y * size + x) * 4;
      pixels[index] = Math.round(mix(r, 255, fgCoverage));
      pixels[index + 1] = Math.round(mix(g, 255, fgCoverage));
      pixels[index + 2] = Math.round(mix(b, 255, fgCoverage));
      pixels[index + 3] = Math.round(bgCoverage * 255);
    }
  }
  return pixels;
}

/* ------------------------------- output ------------------------------ */

const SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 128 128">
  <defs>
    <linearGradient id="g" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#8B5CF6"/>
      <stop offset="1" stop-color="#4F46E5"/>
    </linearGradient>
  </defs>
  <rect width="128" height="128" rx="30" fill="url(#g)"/>
  <g stroke="#FFFFFF" stroke-width="6" stroke-linecap="round">
    <line x1="64" y1="59" x2="38" y2="38"/>
    <line x1="64" y1="59" x2="90" y2="42"/>
    <line x1="64" y1="59" x2="67" y2="92"/>
  </g>
  <circle cx="64" cy="59" r="14" fill="#FFFFFF"/>
  <circle cx="38" cy="38" r="8" fill="#FFFFFF"/>
  <circle cx="90" cy="42" r="8" fill="#FFFFFF"/>
  <circle cx="67" cy="92" r="8" fill="#FFFFFF"/>
</svg>
`;

mkdirSync(OUT_DIR, { recursive: true });
for (const size of SIZES) {
  writeFileSync(join(OUT_DIR, `${size}.png`), encodePng(size, drawIcon(size)));
}
writeFileSync(join(ROOT, 'public', 'icon.svg'), SVG);
console.log(`[icons] generated ${SIZES.map((size) => `${size}px`).join(', ')} + icon.svg`);
