#!/usr/bin/env node
/**
 * Generates Vela's icons:
 * - build/icon.png (512x512 RGBA PNG) and build/icon.ico (Windows multi-size
 *   PNG-in-ICO: 16, 24, 32, 48, 64, 128, 256) — the galaxy star-sail app icon.
 * - build/icon-md.ico (same 7 sizes) — the "MD" tile (Option A, Glyph Tile)
 *   used as the Windows .md file-association icon.
 *
 * Pure Node.js (zero native dependencies) with supersampled anti-aliasing.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const BUILD_DIR = path.join(ROOT, 'build');

// ---------------------------------------------------------------------------
// PNG Encoder (pure JS + zlib)
// ---------------------------------------------------------------------------
const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    }
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // color type RGBA
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace

  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    const rowOff = y * (stride + 1);
    raw[rowOff] = 0; // filter type None
    rgba.copy(raw, rowOff + 1, y * stride, (y + 1) * stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });

  return Buffer.concat([
    signature,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', compressed),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

// ---------------------------------------------------------------------------
// Multi-size ICO Encoder (PNG-in-ICO, standard Vista+ / Electron / Windows)
// ---------------------------------------------------------------------------
function encodeICO(entries) {
  const count = entries.length;
  const headerSize = 6 + count * 16;
  const header = Buffer.alloc(headerSize);

  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (ICO)
  header.writeUInt16LE(count, 4);

  let offset = headerSize;
  const payloads = [];

  for (let i = 0; i < count; i += 1) {
    const { size, png } = entries[i];
    const dirOff = 6 + i * 16;
    header[dirOff] = size >= 256 ? 0 : size;
    header[dirOff + 1] = size >= 256 ? 0 : size;
    header[dirOff + 2] = 0; // color palette
    header[dirOff + 3] = 0; // reserved
    header.writeUInt16LE(1, dirOff + 4); // color planes
    header.writeUInt16LE(32, dirOff + 6); // bits per pixel
    header.writeUInt32LE(png.length, dirOff + 8);
    header.writeUInt32LE(offset, dirOff + 12);

    payloads.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...payloads]);
}

// ---------------------------------------------------------------------------
// Vector Geometry Helpers (normalized 512x512 coordinate space)
// ---------------------------------------------------------------------------
function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function mixColor(c1, c2, t) {
  const k = clamp01(t);
  return [lerp(c1[0], c2[0], k), lerp(c1[1], c2[1], k), lerp(c1[2], c2[2], k)];
}

function blendOver(dst, srcRgb, srcAlpha) {
  const a = clamp01(srcAlpha);
  if (a <= 0) return;
  const outA = a + dst[3] * (1 - a);
  if (outA <= 0) return;
  dst[0] = (srcRgb[0] * a + dst[0] * dst[3] * (1 - a)) / outA;
  dst[1] = (srcRgb[1] * a + dst[1] * dst[3] * (1 - a)) / outA;
  dst[2] = (srcRgb[2] * a + dst[2] * dst[3] * (1 - a)) / outA;
  dst[3] = outA;
}

function blendAdd(dst, srcRgb, srcAlpha) {
  const a = clamp01(srcAlpha);
  if (a <= 0) return;
  dst[0] = Math.min(255, dst[0] + srcRgb[0] * a);
  dst[1] = Math.min(255, dst[1] + srcRgb[1] * a);
  dst[2] = Math.min(255, dst[2] + srcRgb[2] * a);
}

// Signed distance to rounded box centered at (cx, cy) with half-size (hx, hy) and radius r
function sdRoundedBox(x, y, cx, cy, hx, hy, r) {
  const qx = Math.abs(x - cx) - (hx - r);
  const qy = Math.abs(y - cy) - (hy - r);
  const outDist = Math.hypot(Math.max(qx, 0), Math.max(qy, 0));
  const inDist = Math.min(Math.max(qx, qy), 0);
  return outDist + inDist - r;
}

// Sample a cubic Bezier curve into polyline points
function sampleCubic(p0, p1, p2, p3, steps = 48) {
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    const x =
      mt * mt * mt * p0[0] +
      3 * mt * mt * t * p1[0] +
      3 * mt * t * t * p2[0] +
      t * t * t * p3[0];
    const y =
      mt * mt * mt * p0[1] +
      3 * mt * mt * t * p1[1] +
      3 * mt * t * t * p2[1] +
      t * t * t * p3[1];
    pts.push([x, y]);
  }
  return pts;
}

function sampleQuad(p0, p1, p2, steps = 48) {
  const pts = [];
  for (let i = 0; i <= steps; i += 1) {
    const t = i / steps;
    const mt = 1 - t;
    const x = mt * mt * p0[0] + 2 * mt * t * p1[0] + t * t * p2[0];
    const y = mt * mt * p0[1] + 2 * mt * t * p1[1] + t * t * p2[1];
    pts.push([x, y]);
  }
  return pts;
}

function pointInPolygon(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0];
    const yi = poly[i][1];
    const xj = poly[j][0];
    const yj = poly[j][1];
    const intersect = yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const len2 = vx * vx + vy * vy;
  const t = len2 > 0 ? clamp01((wx * vx + wy * vy) / len2) : 0;
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

function distToPolyline(x, y, pts) {
  let minD = Infinity;
  let bestT = 0;
  const last = pts.length - 1;
  for (let i = 0; i < last; i += 1) {
    const d = distToSegment(x, y, pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1]);
    if (d < minD) {
      minD = d;
      bestT = i / last;
    }
  }
  return { dist: minD, t: bestT };
}

// 4-point star sparkle polygon (sharp diamond star)
function makeFourPointStar(cx, cy, outerR, innerR) {
  const pts = [];
  for (let i = 0; i < 8; i += 1) {
    const angle = (i * Math.PI) / 4 - Math.PI / 2;
    const r = i % 2 === 0 ? outerR : innerR;
    pts.push([cx + Math.cos(angle) * r, cy + Math.sin(angle) * r]);
  }
  return pts;
}

// Precompute Vela geometry in 512x512 space
const MAIN_SAIL_POLY = [
  ...sampleCubic([246, 98], [134, 174], [110, 294], [166, 376], 48),
  ...sampleQuad([166, 376], [218, 260], [246, 98], 48).slice(1),
];

const AFT_SAIL_POLY = [
  ...sampleCubic([274, 166], [374, 218], [392, 316], [324, 386], 48),
  ...sampleQuad([324, 386], [284, 292], [274, 166], 48).slice(1),
];

const ORBIT_ARC = sampleQuad([68, 366], [268, 336], [444, 176], 64);
const KEEL_ARC = sampleQuad([128, 398], [248, 418], [368, 376], 48);

const MAIN_STAR_POLY = makeFourPointStar(252, 92, 36, 7.5);
const SUB_STAR_POLY = makeFourPointStar(386, 148, 17, 3.8);

const PIN_STARS = [
  { x: 120, y: 148, r: 5.2, rgb: [224, 242, 254] },
  { x: 96, y: 276, r: 3.6, rgb: [186, 230, 253] },
  { x: 404, y: 314, r: 4.4, rgb: [196, 181, 253] },
  { x: 204, y: 428, r: 3.4, rgb: [147, 197, 253] },
  { x: 344, y: 108, r: 3.0, rgb: [224, 231, 255] },
];

// Color palette
const BG_TOP = [7, 11, 26]; // #070B1A
const BG_MID = [13, 21, 51]; // #0D1533
const BG_BOT = [20, 30, 70]; // #141E46
const NEBULA_CYAN = [56, 189, 248]; // #38BDF8
const NEBULA_VIOLET = [139, 92, 246]; // #8B5CF6
const MAIN_SAIL_TOP = [248, 250, 252]; // #F8FAFC
const MAIN_SAIL_MID = [186, 230, 253]; // #BAE6FD
const MAIN_SAIL_BOT = [56, 189, 248]; // #38BDF8
const AFT_SAIL_TOP = [224, 231, 255]; // #E0E7FF
const AFT_SAIL_MID = [167, 139, 250]; // #A78BFA
const AFT_SAIL_BOT = [79, 70, 229]; // #4F46E5

function samplePixel512(x, y) {
  const out = [0, 0, 0, 0];

  // 1. Rounded square deep-space backdrop
  const boxSd = sdRoundedBox(x, y, 256, 256, 238, 238, 112);
  if (boxSd > 1.5) return out;
  const bgAlpha = clamp01(0.5 - boxSd / 2.0);

  const gradT = clamp01((x * 0.45 + y * 0.55) / 512);
  const baseRgb =
    gradT < 0.5
      ? mixColor(BG_TOP, BG_MID, gradT * 2)
      : mixColor(BG_MID, BG_BOT, (gradT - 0.5) * 2);

  out[0] = baseRgb[0];
  out[1] = baseRgb[1];
  out[2] = baseRgb[2];
  out[3] = bgAlpha;

  // 2. Cosmic nebula radial blooms (clipped to rounded box)
  const dCyan = Math.hypot(x - 362, y - 148) / 235;
  if (dCyan < 1) {
    const g = (1 - dCyan) * (1 - dCyan) * 0.30;
    blendAdd(out, NEBULA_CYAN, g);
  }
  const dViolet = Math.hypot(x - 148, y - 384) / 245;
  if (dViolet < 1) {
    const g = (1 - dViolet) * (1 - dViolet) * 0.28;
    blendAdd(out, NEBULA_VIOLET, g);
  }

  // Soft center glow behind sails
  const dCenter = Math.hypot(x - 246, y - 244) / 185;
  if (dCenter < 1) {
    const g = (1 - dCenter) * (1 - dCenter) * 0.16;
    blendAdd(out, [125, 211, 252], g);
  }

  // 3. Elliptical star-track orbit arc
  const orbit = distToPolyline(x, y, ORBIT_ARC);
  if (orbit.dist < 14) {
    const endFade = Math.sin(orbit.t * Math.PI);
    const core = clamp01((3.6 - orbit.dist) / 2.2) * endFade * 0.52;
    const halo = clamp01((12 - orbit.dist) / 12) * endFade * 0.14;
    if (halo > 0) blendAdd(out, [125, 211, 252], halo);
    if (core > 0) blendOver(out, [186, 230, 253], core * bgAlpha);
  }

  // 4. Secondary Aft Star-Sail (aurora violet-indigo)
  if (pointInPolygon(x, y, AFT_SAIL_POLY)) {
    const t = clamp01((y - 166) / 220);
    const rgb =
      t < 0.5
        ? mixColor(AFT_SAIL_TOP, AFT_SAIL_MID, t * 2)
        : mixColor(AFT_SAIL_MID, AFT_SAIL_BOT, (t - 0.5) * 2);
    blendOver(out, rgb, 0.94 * bgAlpha);
  }

  // 5. Primary Main Star-Sail (luminous silver-white to ice-cyan)
  if (pointInPolygon(x, y, MAIN_SAIL_POLY)) {
    const t = clamp01((y - 98) / 278);
    const rgb =
      t < 0.55
        ? mixColor(MAIN_SAIL_TOP, MAIN_SAIL_MID, t / 0.55)
        : mixColor(MAIN_SAIL_MID, MAIN_SAIL_BOT, (t - 0.55) / 0.45);
    blendOver(out, rgb, 0.98 * bgAlpha);
  }

  // 6. Starlight Keel / Horizon Arc beneath sails
  const keel = distToPolyline(x, y, KEEL_ARC);
  if (keel.dist < 12) {
    const taper = Math.sin(keel.t * Math.PI);
    const halfW = 1.8 + 4.4 * taper;
    const core = clamp01((halfW - keel.dist) / 1.8) * (0.25 + 0.75 * taper);
    if (core > 0) {
      const rgb = mixColor([186, 230, 253], [248, 250, 252], taper);
      blendOver(out, rgb, core * 0.88 * bgAlpha);
    }
  }

  // 7. Vela Constellation Main 4-point Star (γ Velorum) + halo
  const dMainStar = Math.hypot(x - 252, y - 92);
  if (dMainStar < 62) {
    const halo = Math.pow(1 - dMainStar / 62, 2.2) * 0.55;
    blendAdd(out, [186, 230, 253], halo);
  }
  if (pointInPolygon(x, y, MAIN_STAR_POLY)) {
    blendOver(out, [255, 255, 255], bgAlpha);
  }

  // Secondary 4-point star
  const dSubStar = Math.hypot(x - 386, y - 148);
  if (dSubStar < 30) {
    const halo = Math.pow(1 - dSubStar / 30, 2.2) * 0.42;
    blendAdd(out, [186, 230, 253], halo);
  }
  if (pointInPolygon(x, y, SUB_STAR_POLY)) {
    blendOver(out, [240, 249, 255], 0.95 * bgAlpha);
  }

  // Pinpoint constellation stars
  for (const s of PIN_STARS) {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d < s.r * 2.6) {
      const glow = clamp01(1 - d / (s.r * 2.6));
      blendAdd(out, s.rgb, glow * glow * 0.45);
    }
    if (d < s.r + 1) {
      const a = clamp01((s.r + 0.5 - d) / 1.5);
      blendOver(out, [255, 255, 255], a * 0.92 * bgAlpha);
    }
  }

  // 8. Subtle crisp rim highlight around rounded squircle
  const rimDist = Math.abs(boxSd + 3.0);
  if (rimDist < 2.5) {
    const rimA = clamp01((2.2 - rimDist) / 2.2) * 0.24;
    blendOver(out, [186, 230, 253], rimA * bgAlpha);
  }

  out[3] = bgAlpha;
  return out;
}

// ---------------------------------------------------------------------------
// Markdown file icon (Option A "Glyph Tile", mirrors options/vela-md-option-a.svg)
// 512x512 viewBox:
//   tile     rounded rect (18,18) 476x476 rx112, fill #1B1E24, stroke #343A46 8
//   accent   rounded rect (202,352) 108x18 rx9, fill #38BDF8
//   M path   M 140,300 L 140,190 L 183,284 L 226,190 L 226,300 (stroke 32, round join, butt cap)
//   D path   M 284,190 H 325 A 47,47 0 0 1 325,284 H 284 Z (stroke 32, round join)
// ---------------------------------------------------------------------------
const MD_TILE_FILL = [27, 30, 36]; // #1B1E24
const MD_TILE_STROKE = [52, 58, 70]; // #343A46
const MD_ACCENT = [56, 189, 248]; // #38BDF8
const MD_GLYPH = [245, 247, 250]; // #F5F7FA

const MD_M_POINTS = [
  [140, 300],
  [140, 190],
  [183, 284],
  [226, 190],
  [226, 300],
];
const MD_STROKE_HALF = 16;
const MD_GLYPH_AA = 1.2;

function mdGlyphDistance(x, y, strokeHalf = MD_STROKE_HALF, scale = 1) {
  // Optional optical scaling for tiny raster sizes: scale the glyph geometry
  // about the glyph center (same paths/proportions, just larger and bolder).
  let gx = x;
  let gy = y;
  if (scale !== 1) {
    gx = 256 + (x - 256) / scale;
    gy = 237 + (y - 237) / scale;
  }
  const half = strokeHalf / scale;

  // M: round joins at the vertices, flat (butt) ends at the two bottom tips (y = 300).
  const mDist = distToPolyline(gx, gy, MD_M_POINTS).dist;
  const mSd = Math.max(mDist - half, gy - 300);

  // D: closed outline — left stem (x=284), top/bottom bars (y=190/284), right
  // semicircle r=47 centered at (325,237). The arc meets the bars tangentially.
  const dx = gx - 325;
  const dy = gy - 237;
  let dDist = Math.min(
    distToSegment(gx, gy, 284, 190, 325, 190),
    distToSegment(gx, gy, 284, 284, 325, 284),
    distToSegment(gx, gy, 284, 190, 284, 284),
  );
  if (dx >= 0) {
    dDist = Math.min(dDist, Math.abs(Math.hypot(dx, dy) - 47));
  }
  const dSd = dDist - half;

  return Math.min(mSd, dSd) * scale;
}

function samplePixel512Md(x, y, hint = null) {
  const out = [0, 0, 0, 0];

  // Tile: outer rounded box (stroke color), then inset fill box.
  const outerSd = sdRoundedBox(x, y, 256, 256, 242, 242, 116);
  if (outerSd > 1) return out;
  blendOver(out, MD_TILE_STROKE, clamp01(0.5 - outerSd));

  const innerSd = sdRoundedBox(x, y, 256, 256, 234, 234, 108);
  blendOver(out, MD_TILE_FILL, clamp01(0.5 - innerSd));

  // Cyan short underline.
  const underlineSd = sdRoundedBox(x, y, 256, 361, 54, 9, 9);
  blendOver(out, MD_ACCENT, clamp01(0.5 - underlineSd));

  // Geometric "MD" monoline glyphs.
  const glyphSd = hint
    ? mdGlyphDistance(x, y, hint.strokeHalf, hint.scale)
    : mdGlyphDistance(x, y);
  if (glyphSd < MD_GLYPH_AA) {
    blendOver(out, MD_GLYPH, clamp01(0.5 - glyphSd / MD_GLYPH_AA));
  }

  return out;
}

// Optical hint for the 16px layer only: at 512 -> 16 scale the 32-unit strokes
// are 1px and the M/D gap is under 1px, so the glyphs fuse. Scaling the same
// geometry up 1.25x with a 40-unit stroke keeps "MD" legible at 16px; all
// larger layers rasterize the unmodified SVG geometry.
const MD_16PX_HINT = { scale: 1.25, strokeHalf: 20 };

function renderIcon(size, samplesPerAxis, sampler = samplePixel512) {
  const rgba = Buffer.alloc(size * size * 4);
  const totalSamples = samplesPerAxis * samplesPerAxis;
  const scale = 512 / size;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let rAcc = 0;
      let gAcc = 0;
      let bAcc = 0;
      let aAcc = 0;

      for (let sy = 0; sy < samplesPerAxis; sy += 1) {
        const y = (py + (sy + 0.5) / samplesPerAxis) * scale;
        for (let sx = 0; sx < samplesPerAxis; sx += 1) {
          const x = (px + (sx + 0.5) / samplesPerAxis) * scale;
          const c = sampler(x, y);
          // Premultiply for accurate alpha averaging
          rAcc += c[0] * c[3];
          gAcc += c[1] * c[3];
          bAcc += c[2] * c[3];
          aAcc += c[3];
        }
      }

      const avgA = aAcc / totalSamples;
      const idx = (py * size + px) * 4;
      if (avgA > 1e-6) {
        rgba[idx] = Math.round(clamp01(rAcc / (aAcc * 255)) * 255);
        rgba[idx + 1] = Math.round(clamp01(gAcc / (aAcc * 255)) * 255);
        rgba[idx + 2] = Math.round(clamp01(bAcc / (aAcc * 255)) * 255);
        rgba[idx + 3] = Math.round(clamp01(avgA) * 255);
      } else {
        rgba[idx] = 0;
        rgba[idx + 1] = 0;
        rgba[idx + 2] = 0;
        rgba[idx + 3] = 0;
      }
    }
  }

  return encodePNG(size, size, rgba);
}

fs.mkdirSync(BUILD_DIR, { recursive: true });

console.log('Generating Vela 512x512 PNG...');
const png512 = renderIcon(512, 2);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.png'), png512);

const icoSizes = [16, 24, 32, 48, 64, 128, 256];
const icoEntries = [];
for (const size of icoSizes) {
  const ss = size <= 48 ? 4 : size <= 128 ? 3 : 2;
  console.log(`Generating ICO layer ${size}x${size} (${ss}x${ss} SSAA)...`);
  icoEntries.push({ size, png: renderIcon(size, ss) });
}

const icoBuf = encodeICO(icoEntries);
fs.writeFileSync(path.join(BUILD_DIR, 'icon.ico'), icoBuf);
console.log(`Done! build/icon.png (${png512.length} bytes), build/icon.ico (${icoBuf.length} bytes, ${icoEntries.length} layers).`);

console.log('Generating Markdown file icon (Option A Glyph Tile)...');
const mdIcoEntries = [];
for (const size of icoSizes) {
  const ss = size <= 32 ? 8 : size <= 64 ? 6 : size <= 128 ? 4 : 3;
  const hint = size <= 16 ? MD_16PX_HINT : null;
  console.log(`Generating icon-md.ico layer ${size}x${size} (${ss}x${ss} SSAA${hint ? ', 16px optical hint' : ''})...`);
  mdIcoEntries.push({ size, png: renderIcon(size, ss, (x, y) => samplePixel512Md(x, y, hint)) });
}

const mdIcoBuf = encodeICO(mdIcoEntries);
fs.writeFileSync(path.join(BUILD_DIR, 'icon-md.ico'), mdIcoBuf);
console.log(`Done! build/icon-md.ico (${mdIcoBuf.length} bytes, ${mdIcoEntries.length} layers).`);
