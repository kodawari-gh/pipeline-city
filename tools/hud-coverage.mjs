// Visible scene share, the method of docs/pipeline-city-menu-ui/reference/coverage.py (ACCEPTANCE.md section 5).
// Usage: node tools/hud-coverage.mjs with-ui.png without-ui.png [--dilate 12] [--threshold 6] [--min 88]
// Both screenshots show the same paused frame. A pixel is covered when any channel differs by more than the
// threshold; the covered mask grows by a square of side 2r+1. Prints the unobstructed share in %.
// With --min, exit code 1 when the share is below it (package: 88 desktop, 80 phone; HUD reference 90.6).
// Reads 8-bit, non-interlaced PNG (RGB or RGBA), as headless Chrome writes it. No dependencies.
import { readFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

/** @param {string} path */
function chunks(path) {
  const buf = readFileSync(path);
  let pos = 8;
  let header = Buffer.alloc(13);
  /** @type {Buffer[]} */
  const idat = [];
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos),
      tag = buf.toString('latin1', pos + 4, pos + 8),
      d = buf.subarray(pos + 8, pos + 8 + len);
    if (tag === 'IHDR') {
      header = d;
    } else if (tag === 'IDAT') {
      idat.push(d);
    } else if (tag === 'IEND') {
      break;
    }
    pos += 12 + len;
  }
  return { header, idat };
}

/** The Paeth predictor: the neighbour (left, up, up-left) nearest to `a + b - c`. */
function paeth(/** @type {number} */ a, /** @type {number} */ b, /** @type {number} */ c) {
  const p = a + b - c,
    pa = Math.abs(p - a),
    pb = Math.abs(p - b),
    pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) {
    return a;
  }
  return pb <= pc ? b : c;
}

/** @param {number} filter @param {{ a: number; b: number; c: number }} near */
function predict(filter, { a, b, c }) {
  switch (filter) {
    case 1: {
      return a;
    }
    case 2: {
      return b;
    }
    case 3: {
      return (a + b) >> 1;
    }
    case 4: {
      return paeth(a, b, c);
    }
    default: {
      return 0;
    }
  }
}

/** @param {Buffer} raw @param {{ stride: number; h: number; ch: number }} size */
function removeFilters(raw, { stride, h, ch }) {
  const out = Buffer.alloc(h * stride);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)] ?? 0,
      src = y * (stride + 1) + 1,
      dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i] ?? 0,
        a = i >= ch ? (out[dst + i - ch] ?? 0) : 0,
        b = y > 0 ? (out[dst - stride + i] ?? 0) : 0,
        c = y > 0 && i >= ch ? (out[dst - stride + i - ch] ?? 0) : 0;
      out[dst + i] = (x + predict(f, { a, b, c })) & 255;
    }
  }
  return out;
}

/** The channel count of a PNG colour type (0: not supported here). */
const channels = (/** @type {number | undefined} */ type) => {
  if (type === 6) {
    return 4;
  }
  return type === 2 ? 3 : 0;
};

/** @param {string} path */
function readPng(path) {
  const { header, idat } = chunks(path);
  const w = header.readUInt32BE(0),
    h = header.readUInt32BE(4);
  const ch = channels(header.readUInt8(9));
  if (header.readUInt8(8) !== 8 || ch === 0 || header.readUInt8(12) !== 0) {
    throw new Error(`${path}: only 8-bit non-interlaced RGB/RGBA PNG is supported`);
  }
  const data = removeFilters(inflateSync(Buffer.concat(idat)), { stride: w * ch, h, ch });
  return { w, h, ch, data };
}

/**
 * 1D max filter of radius r over a 0/1 array of rows (axis 0 = along a column, 1 = along a row), by prefix sums.
 * @param {Uint8Array} m
 * @param {{ w: number; h: number; r: number }} size
 * @param {0 | 1} axis
 */
function grow(m, { w, h, r }, axis) {
  const out = new Uint8Array(w * h),
    along = axis === 1;
  const n = along ? w : h,
    lines = along ? h : w,
    step = along ? 1 : w,
    lstep = along ? w : 1;
  const c = new Int32Array(n + 1);
  for (let l = 0; l < lines; l++) {
    const base = l * lstep;
    for (let i = 0; i < n; i++) {
      c[i + 1] = (c[i] ?? 0) + (m[base + i * step] ?? 0);
    }
    for (let i = 0; i < n; i++) {
      out[base + i * step] = (c[Math.min(n, i + r + 1)] ?? 0) - (c[Math.max(0, i - r)] ?? 0) > 0 ? 1 : 0;
    }
  }
  return out;
}

/**
 * 1 for each pixel whose red, green or blue differs by more than the threshold.
 * @param {ReturnType<typeof readPng>} a
 * @param {ReturnType<typeof readPng>} b
 * @param {number} threshold
 */
function difference(a, b, threshold) {
  const m = new Uint8Array(a.w * a.h);
  for (let p = 0; p < m.length; p++) {
    for (let k = 0; k < 3; k++) {
      if (Math.abs((a.data[p * a.ch + k] ?? 0) - (b.data[p * b.ch + k] ?? 0)) > threshold) {
        m[p] = 1;
        break;
      }
    }
  }
  return m;
}

/** @param {string} uiPath @param {string} noUiPath @param {{ dilate?: number; threshold?: number }} [options] */
export function unobstructed(uiPath, noUiPath, { dilate = 12, threshold = 6 } = {}) {
  const a = readPng(uiPath),
    b = readPng(noUiPath);
  if (a.w !== b.w || a.h !== b.h) {
    throw new Error(`size mismatch: ${a.w}x${a.h} vs ${b.w}x${b.h}`);
  }
  let m = difference(a, b, threshold);
  if (dilate > 0) {
    const size = { w: a.w, h: a.h, r: dilate };
    m = grow(grow(m, size, 0), size, 1);
  }
  let covered = 0;
  for (const v of m) {
    covered += v;
  }
  return Math.round(1000 * (1 - covered / m.length)) / 10;
}

const args = process.argv.slice(2),
  opt = (/** @type {string} */ k, /** @type {number} */ d) => {
    const i = args.indexOf(k);
    return i === -1 ? d : Number(args.splice(i, 2)[1]);
  };
if (process.argv[1]?.endsWith('hud-coverage.mjs') === true) {
  const dilate = opt('--dilate', 12),
    threshold = opt('--threshold', 6),
    min = opt('--min', Number.NaN);
  const [uiPath, noUiPath] = args;
  if (args.length !== 2 || uiPath === undefined || noUiPath === undefined) {
    console.error(
      'usage: node tools/hud-coverage.mjs with-ui.png without-ui.png [--dilate 12] [--threshold 6] [--min 88]',
    );
    process.exit(2);
  }
  const share = unobstructed(uiPath, noUiPath, { dilate, threshold });
  console.log(`unobstructed ${share} %`);
  if (!Number.isNaN(min) && share < min) {
    console.error(`below ${min} %`);
    process.exit(1);
  }
}
